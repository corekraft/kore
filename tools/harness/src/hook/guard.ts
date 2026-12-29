import { createHash } from "node:crypto";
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
  helpExemptOn,
  hostFacts,
  secretNarrowOn,
  terminalNotice,
  terminalRoleFacts,
} from "./guard-host-shell.js";
import { launchRoot } from "./guard-launch-root.js";
import { recordEvent } from "./ledger-event.js";
import type { CliDeps, CommandHelp } from "../runtime/index.js";
import { hookCommand, type HookResult } from "./io.js";

export { evaluate };

function callDirectory(call: { cwd?: unknown }, root: string): string {
  return typeof call.cwd === "string" && call.cwd !== "" ? call.cwd : root;
}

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

function backgroundMark(call: GuardCall): { background?: true } {
  return call.tool_input?.["run_in_background"] === true
    ? { background: true }
    : {};
}

function startWaits(deps: CliDeps, call: GuardCall) {
  const started = recordEvent(
    deps,
    "tool.start",
    call,
    undefined,
    backgroundMark(call),
  );
  const noticeReady = terminalNotice(deps);
  void noticeReady.catch(() => undefined);
  return { started, noticeReady };
}

function modeFrom(inventory: Inventory | undefined): (rule: string) => Mode {
  return (rule) => (inventory ? modeOf(inventory, rule) : "enforce");
}

async function recordAudits(
  deps: CliDeps,
  call: GuardCall,
  rules: readonly string[],
): Promise<void> {
  for (const rule of rules) {
    await recordEvent(deps, "guard.audit", call, undefined, { label: rule });
  }
}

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

export async function guardContext(
  deps: CliDeps,
  root: string,
  call: GuardCall,
): Promise<{ context: Parameters<typeof evaluate>[1]; problem: string }> {
  const readFile = (path: string) => deps.fs.readFile(path);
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
  const context: Parameters<typeof evaluate>[1] = {
    ...(await terminalRoleFacts(deps)),
    root,
    cwd: callDirectory(call, root),
    ...(await hostFacts(deps.env, deps.fs, root)),
    helpExempt: await helpExemptOn(deps.fs, root, call),
    secretNarrow: await secretNarrowOn(deps.fs, root),
    readFile,
    globMatches: (pattern, directory) =>
      deps.fs.hasGlobMatch(directory ?? callDirectory(call, root), pattern),
    modeOf: modeFrom(inventory),
    denyRules: inventory ? denyRules(inventory) : [],
  };
  return { context, problem };
}

export async function guard(
  payload: unknown,
  deps: CliDeps,
): Promise<HookResult> {
  if (payload === undefined) {
    return {};
  }
  const call = asCall(payload);
  const { started, noticeReady } = startWaits(deps, call);
  const root = await launchRoot(deps, callDirectory(call, deps.cwd));
  const { context, problem } = await guardContext(deps, root, call);
  const notice = await noticeReady;
  const verdict = await withWriterBudget(
    await evaluate(payload, context),
    call,
    deps.fs,
    root,
    (rule) => context.modeOf(rule),
  );
  await started;

  if (verdict.action === "block") {
    await recordEvent(deps, "tool.end", call, "failure");
    await recordEvent(deps, "guard.block", call, undefined, {
      label: verdict.rule,
      id: blockId(call, verdict.rule),
    });
    return { code: 2, stderr: `${verdict.message}${problem}${notice}\n` };
  }
  if (verdict.action === "warn") {
    await recordAudits(deps, call, verdict.rules ?? [verdict.rule]);
    return contextOutput(`${verdict.message}${notice}`);
  }
  return contextOutput(notice.trimStart());
}

const guardHelp: CommandHelp = {
  purpose:
    "Enforces the rules in AGENTS.md that can be checked mechanically, on every tool call the host is about to run: it blocks a call that breaks a rule set to enforce, and warns about a call that breaks a rule in audit mode. The host sends the call as PreToolUse JSON on stdin.",
  when: "The host runs it before every tool call, as .claude/settings.json wires it. A rule's mode is set in .claude/guardrails.yaml.",
  whenNot:
    "To check whether a rule change would block calls already made, run harness guardrail replay; to see each rule's mode, run harness guardrail status.",
  flags: {
    strict:
      "Accepted for uniformity: a fault already exits 2 here, so --strict changes nothing.",
  },
  examples: [
    {
      command: "harness hook guard",
      shows:
        "the call on stdin decides the output: a blocked call exits 2 with the rule's reason on stderr, and an allowed call exits 0 with nothing printed",
    },
  ],
  exits: [
    {
      code: 0,
      meaning:
        "the call is allowed, or only warned about (the warning is printed as additionalContext on stdout); empty or malformed stdin is allowed too, so a broken payload never blocks",
    },
    {
      code: 2,
      meaning:
        "the call is blocked: a rule blocks it, or a lookup or a rule threw, and stderr names the rule or the failed lookup and why",
    },
  ],
  effects: {
    kind: "mutates",
    detail:
      "appends stage-ledger events: tool.start for each call; on a block, tool.end (failure) and guard.block, which names the rule but never the command, and no github.call, since the blocked command never ran; on a warning, guard.audit for each rule that fired. It reads .claude/guardrails.yaml and writes no file",
  },
  seeAlso: ["guardrail status", "guardrail replay", "hook feedback"],
};

export const guardHook = hookCommand(
  "guard",
  "block or warn on tool calls that break a mechanical rule (PreToolUse)",
  ({ deps, payload }) => guard(payload, deps),
  {
    faultCode: 2,
    faultHint:
      "correct the cause named above, or rebuild with `mise run harness-build` in a terminal outside this session",
    help: guardHelp,
  },
);
