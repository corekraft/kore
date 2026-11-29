// The writer token budget (idea 0088): a writer that reaches the handoff point is stopped by the
// guard and may only hand its work back. The count is the harness's own (the tokens token.usage
// records: input, output and cache creation, never cache reads), read from the writer's transcript
// through a state file of its own, so reading it never moves the stop hook's count. The flag is
// read from the local overlay and is off in every other one; off, the guard reads no transcript.

import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Mode } from "../guardrail/index.js";
import type { FileSystem } from "../runtime/index.js";
import { readTokens } from "./feedback-tokens.js";
import type { GuardCall } from "./guard-evaluate.js";
import { localFlagOn } from "./guard-local-flag.js";
import { block, warn, weigh, type Hit, type Verdict } from "./guard-verdict.js";

/** The flag that turns the budget on, read from the local overlay (off there by default). */
export const WRITER_BUDGET_FLAG = "writer-token-budget";
/** The rule a stopped writer's block names, so the flow report counts it. */
export const BUDGET_RULE = "writer-token-budget";
/** The cumulative tokens at which a writer stops and hands back: 20,000 under the 100,000 limit (idea 0088). */
export const HANDOFF_TOKENS = 80_000;

const WRITER_ROLE = "writer";

const MESSAGE =
  "This writer has reached the handoff point of 80,000 cumulative tokens; the limit is 100,000. Stop the work now. Commit and push your branch: write the commit message to a file under .kore/report and run `git commit -F .kore/report/<file>`, since a commit command holding ( ) < > $ or a heredoc is stopped. Then write the handoff under .kore/report and run `node skills/bin/harness.mjs session report --outcome blocked --file <path>`. The handoff names the branch, the diff, the checks run and the remaining work. Until then only git status, diff, log, show, add, commit and push, the session report, and writes under .kore/report are allowed.";

/** One shell command from the handoff list, with no chaining, pipes, substitutions or newlines. */
const HANDOFF_COMMAND =
  /^(git (status|diff|log|show|add|commit|push)|node skills\/bin\/harness\.mjs session report)(\s[^;&|<>$`(){}\n\r]*)?$/;
/** A file under .kore/report, the one place a stopped writer may write. */
const REPORT_PATH = /(^|\/)\.kore\/report\//;

/** The state file the budget reads the writer's transcript through, apart from the stop hook's. */
export const budgetStateFile = (session: unknown): string =>
  join(
    tmpdir(),
    `kore-budget-${(typeof session === "string" ? session : "default").replace(/[^\w.-]/g, "_")}.json`,
  );

/** Whether the call is one a stopped writer may still make: a handoff command, or a write to the report. */
function handoffAllowed(call: GuardCall): boolean {
  const input = call.tool_input ?? {};
  if (call.tool_name === "Bash") {
    const command = input["command"];
    return typeof command === "string" && HANDOFF_COMMAND.test(command);
  }
  if (call.tool_name === "Write" || call.tool_name === "Edit") {
    const path = input["file_path"];
    return (
      typeof path === "string" && REPORT_PATH.test(path) && !path.includes("..")
    );
  }
  return false;
}

/**
 * The guard's final verdict for one call. A rule's block stands as it is, and the budget is not
 * asked. Otherwise, past the handoff point, the budget's hit decides: a block stops the call, and
 * an audit warning joins the rules' own warnings, so each rule that fired is still recorded.
 */
export async function withWriterBudget(
  verdict: Verdict,
  call: GuardCall,
  fs: FileSystem,
  root: string,
  modeOf: (rule: string) => Mode = () => "enforce",
): Promise<Verdict> {
  if (verdict.action === "block") {
    return verdict;
  }
  const hit = await writerBudgetHit(call, fs, root, modeOf(BUDGET_RULE));
  if (hit === null) {
    return verdict;
  }
  if (hit.action === "block") {
    return hit;
  }
  return verdict.action === "allow" ? hit : weigh([verdict, hit]);
}

/**
 * The budget's finding for one writer call past the handoff point: a block with the handoff text
 * in enforce mode, a warning with it in audit mode (AGENTS.md, Audit before enforce), or null when
 * the call may run (not a writer, the flag is off, under the point, or a handoff call).
 * Best effort: with no transcript path there is nothing to count, so the call is let through.
 */
export async function writerBudgetHit(
  call: GuardCall,
  fs: FileSystem,
  root: string,
  mode: Mode = "enforce",
): Promise<Hit | null> {
  if (call.agent_type !== WRITER_ROLE) {
    return null;
  }
  if (!(await localFlagOn(fs, root, WRITER_BUDGET_FLAG))) {
    return null;
  }
  if (typeof call.transcript_path !== "string" || call.transcript_path === "") {
    return null;
  }
  const { total } = await readTokens(
    fs,
    call.transcript_path,
    budgetStateFile(call.session_id),
  );
  if (total < HANDOFF_TOKENS || handoffAllowed(call)) {
    return null;
  }
  // The rule is named literally here, as every guard rule is, so the inventory's source check reads it.
  return mode === "audit"
    ? warn("writer-token-budget", MESSAGE)
    : block("writer-token-budget", MESSAGE);
}
