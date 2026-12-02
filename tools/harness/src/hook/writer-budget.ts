import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Mode } from "../guardrail/index.js";
import type { FileSystem } from "../runtime/index.js";
import { readTokens } from "./feedback-tokens.js";
import type { GuardCall } from "./guard-evaluate.js";
import { localFlagOn } from "./guard-local-flag.js";
import { block, warn, weigh, type Hit, type Verdict } from "./guard-verdict.js";

export const WRITER_BUDGET_FLAG = "writer-token-budget";
export const BUDGET_RULE = "writer-token-budget";
export const HANDOFF_TOKENS = 80_000;

const WRITER_ROLE = "writer";

const MESSAGE =
  "This writer has reached the handoff point of 80,000 cumulative tokens; the limit is 100,000. Stop the work now. Commit and push your branch: write the commit message to a file under .kore/report and run `git commit -F .kore/report/<file>`, since a commit command holding ( ) < > $ or a heredoc is stopped. Then write the handoff under .kore/report and run `node skills/bin/harness.mjs session report --outcome blocked --file <path>`. The handoff names the branch, the diff, the checks run and the remaining work. Until then only git status, diff, log, show, add, commit and push, the session report, and writes under .kore/report are allowed.";

const HANDOFF_COMMAND =
  /^(git (status|diff|log|show|add|commit|push)|node skills\/bin\/harness\.mjs session report)(\s[^;&|<>$`(){}\n\r]*)?$/;
const REPORT_PATH = /(^|\/)\.kore\/report\//;

export const budgetStateFile = (session: unknown): string =>
  join(
    tmpdir(),
    `kore-budget-${(typeof session === "string" ? session : "default").replace(/[^\w.-]/g, "_")}.json`,
  );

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
  return mode === "audit"
    ? warn("writer-token-budget", MESSAGE)
    : block("writer-token-budget", MESSAGE);
}
