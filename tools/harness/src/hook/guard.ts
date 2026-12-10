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
  terminalNotice,
  terminalRoleFacts,
} from "./guard-host-shell.js";
import { launchRoot } from "./guard-launch-root.js";
import { recordEvent } from "./ledger-event.js";
import type { CliDeps } from "../runtime/index.js";
import type { HookResult } from "./io.js";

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
  const notice = await noticeReady;
  const verdict = await withWriterBudget(
    await evaluate(payload, {
      ...(await terminalRoleFacts(deps)),
      root,
      cwd: callDirectory(call, root),
      ...(await hostFacts(deps.env, deps.fs, root)),
      helpExempt: await helpExemptOn(deps.fs, root, call),
      readFile,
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
