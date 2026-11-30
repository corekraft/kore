import { createHash } from "node:crypto";
// PreToolUse guard: enforces mechanically checkable rules from AGENTS.md.
// Plan: infra/plans/3-agent-harness.md (Step 2).
//
// Contract: reads the tool call as JSON on stdin. Exit 2 with the reason on
// stderr blocks the call. A warning is returned as additionalContext. Malformed
// input fails open, because a broken guard must not stop all work.
//
// The root is the git top level of CLAUDE_PROJECT_DIR, else of the payload's cwd. The guardrail
// inventory (.claude/guardrails.yaml) is found from that root, walking up
// through its parents when the root is a subdirectory of the repository.
import {
  asCall,
  evaluate,
  withWriterBudget,
  type GuardCall,
} from "./guard-evaluate.js";
import {
  GuardrailError,
  modeOf,
  denyRules,
  findInventory,
  type Inventory,
  type Mode,
} from "../guardrail/index.js";
import {
  factoryRolesFor,
  helpExemptOn,
  hostFacts,
  terminalNotice,
  terminalRoleFacts,
} from "./guard-host-shell.js";
import { launchRoot } from "./guard-launch-root.js";
import { recordEvent } from "./ledger-event.js";
import type { CliDeps } from "../runtime/index.js";
import type { HookResult } from "./io.js";

export { evaluate };

// Globs resolve from the call's directory, as the shell runs them; the root when the payload has none.
function callDirectory(call: { cwd?: unknown }, root: string): string {
  return typeof call.cwd === "string" && call.cwd !== "" ? call.cwd : root;
}

/**
 * The role the hc terminal's session record names, and whether factory-roles binds the call's role:
 * the record's role first, else the payload's agent type; read only for a flagged role (idea 0090).
 */
async function roleContext(
  deps: CliDeps,
  root: string,
  call: GuardCall,
): Promise<{ role?: string; factoryRoles: boolean }> {
  const facts = await terminalRoleFacts(deps);
  return {
    ...facts,
    factoryRoles: await factoryRolesFor(
      deps.fs,
      root,
      facts.role ?? call.agent_type,
    ),
  };
}

/** Runs the guard against the payload the host sent; a block exits 2. */
/** One id per session, rule and call: the same blocked call retried is the same block. */
function blockId(
  call: { session_id?: unknown; tool_input?: unknown },
  rule: string,
): string {
  const hash = createHash("sha256")
    .update(JSON.stringify(call.tool_input ?? null))
    .digest("hex")
    .slice(0, 16);
  return `guard.block:${String(call.session_id)}:${rule}:${hash}`;
}

/**
 * The background mark on a tool.start whose command runs in the background (#854), so the
 * stall check leaves its pane out. A foreground call carries none; the rules never read it.
 */
function backgroundMark(call: GuardCall): { background?: true } {
  return call.tool_input?.["run_in_background"] === true
    ? { background: true }
    : {};
}

/** A rule's mode from the inventory; with no usable inventory every rule enforces (fail closed). */
function modeFrom(inventory: Inventory | undefined): (rule: string) => Mode {
  return (rule) => (inventory ? modeOf(inventory, rule) : "enforce");
}

/** Records one guard.audit event for each audit-mode rule that fired on the call. */
async function recordAudits(
  deps: CliDeps,
  call: GuardCall,
  rules: readonly string[],
): Promise<void> {
  for (const rule of rules) {
    await recordEvent(deps, "guard.audit", call, undefined, { label: rule });
  }
}

/** The host's output for a call that is not blocked: the text as additional context, or nothing when there is none. */
function contextOutput(text: string): HookResult {
  return text === ""
    ? {}
    : {
        stdout: JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "PreToolUse",
            additionalContext: text,
          },
        }),
      };
}

export async function guard(
  payload: unknown,
  deps: CliDeps,
): Promise<HookResult> {
  if (payload === undefined) {
    return {};
  }
  const call = asCall(payload);
  const root = await launchRoot(deps, callDirectory(call, deps.cwd));
  // Recording runs beside the rules, so resolving the ledger root never adds to the guard's latency.
  const started = recordEvent(
    deps,
    "tool.start",
    call,
    undefined,
    backgroundMark(call),
  );
  const readFile = (path: string) => deps.fs.readFile(path);
  // Fail closed: with no usable inventory every rule enforces, and the cause is named.
  let inventory: Inventory | undefined;
  let problem = "";
  try {
    inventory = await findInventory(readFile, root);
  } catch (error) {
    if (!(error instanceof GuardrailError)) {
      throw error;
    }
    problem = `\n[guard] Every rule is enforcing because ${error.message}`;
  }
  // A notice names an hc terminal whose own session record cannot be read: the call still gets its verdict.
  const notice = await terminalNotice(deps);
  // The writer token budget (idea 0088) stops a writer past its handoff point; a rule's own block stands.
  const verdict = await withWriterBudget(
    await evaluate(payload, {
      // The record's role, and whether factory-roles binds the call's role (idea 0090).
      ...(await roleContext(deps, root, call)),
      root,
      cwd: callDirectory(call, root),
      // The home a leading ~ expands to, and whether the hook's own environment names bash (the zsh rules skip only then).
      ...(await hostFacts(deps.env, deps.fs, root)),
      // Whether the local overlay turns gated-help-exempt on; read only for a Bash call that asks for help (#973).
      helpExempt: await helpExemptOn(deps.fs, root, call),
      readFile,
      // Globs resolve from the directory the command runs in, as the shell runs them; the call's when none is given.
      globMatches: (pattern, directory) =>
        deps.fs.hasGlobMatch(directory ?? callDirectory(call, root), pattern),
      modeOf: modeFrom(inventory),
      denyRules: inventory ? denyRules(inventory) : [],
    }),
    call,
    deps.fs,
    root,
    modeFrom(inventory),
  );
  await started;

  if (verdict.action === "block") {
    // A blocked call never reaches the post-tool hook, so close its start here.
    await recordEvent(deps, "tool.end", call, "failure");
    // The rule name only, never the command: the flow report counts blocks per rule.
    // The id carries a hash of the call, so a retry of the same blocked call counts once.
    await recordEvent(deps, "guard.block", call, undefined, {
      label: verdict.rule,
      id: blockId(call, verdict.rule),
    });
    return { code: 2, stderr: `${verdict.message}${problem}${notice}\n` };
  }
  if (verdict.action === "warn") {
    // A warning is an audit-mode rule firing; the ledger counts it for the retro.
    await recordAudits(deps, call, verdict.rules ?? [verdict.rule]);
    return contextOutput(`${verdict.message}${notice}`);
  }
  return contextOutput(notice.trimStart());
}
