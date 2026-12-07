import { NO_THROWAWAY_NOTE, throwawayPasswordFor } from "../evidence/index.js";
import {
  ProofError,
  rehearseFlag,
  type RehearseResult,
} from "../proof/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { refusalsOf } from "./pr-evidence-command.js";
import { proofRehearseHelp } from "./proof-rehearse-help.js";

const ENVIRONMENT = "local";

const NO_TEST =
  "harness proof rehearse needs at least one --test, the command that runs the flag's tests at the head. Pass --test '<command>' once per test, then rerun.";

function whereOf(object: {
  kind: string;
  namespace: string;
  name: string;
}): string {
  const named =
    object.namespace === ""
      ? object.name
      : `${object.namespace}/${object.name}`;
  return `${object.kind} ${named}`;
}

function throwawayOf(result: RehearseResult): string {
  return result.throwawayGiven
    ? "given on stdin to every render of this rehearsal"
    : NO_THROWAWAY_NOTE;
}

function textOf(flag: string, result: RehearseResult): string {
  const { record, comparison, onRender, failures, passed, path } = result;
  const tests = record.tests.map(
    (run, index) => `  test ${index + 1}: ${run.command} exits ${run.code}\n`,
  );
  const off = comparison.identical
    ? "identical to main"
    : "differs from main (see the failures)";
  const on = onRender.ok ? "ok" : `failed: ${onRender.reason}`;
  const verdict = passed
    ? "Rehearsal passed."
    : `Rehearsal failed: ${failures.join("; ")}.`;
  const leftOut = comparison.leftOut.map(
    ({ object, path: field }) =>
      `  left out: ${whereOf(object)}, field ${field}\n`,
  );
  return [
    `Rehearsal of ${flag} at head ${record.head.slice(0, 12)} (environment ${ENVIRONMENT}):`,
    ...tests,
    `  flag-off render: ${off} (charts only)`,
    `  fields left out of the flag-off comparison: ${comparison.leftOut.length}`,
    ...leftOut,
    `  flag-on render: ${on}`,
    `  throwaway admin password: ${throwawayOf(result)}`,
    record.offRenderNote,
    record.offRenderLimit,
    `Evidence record: ${path}`,
    verdict,
    "",
  ].join("\n");
}

function jsonOf(flag: string, result: RehearseResult): string {
  const { record, comparison, onRender, failures, passed, path } = result;
  return `${JSON.stringify({
    flag,
    head: record.head,
    environment: ENVIRONMENT,
    passed,
    failures,
    tests: record.tests.map((run) => ({
      command: run.command,
      exit: run.code,
    })),
    offRender: {
      identical: comparison.identical,
      mainIdentical: comparison.mainIdentical,
      scope: record.offRenderScope,
      note: record.offRenderNote,
      limit: record.offRenderLimit,
      leftOut: comparison.leftOut,
      differences: comparison.differences,
      mainDifferences: comparison.mainDifferences,
    },
    onRender: onRender.ok
      ? { ok: true }
      : { ok: false, reason: onRender.reason },
    throwawayAdminPassword: throwawayOf(result),
    record: path,
  })}\n`;
}

export async function proofRehearseRun(
  context: CommandContext,
): Promise<number> {
  const { deps, json } = context;
  try {
    const flag = context.operand?.trim() ?? "";
    if (flag === "") {
      throw new ProofError(
        "harness proof rehearse needs the flag's name, such as ingress-agentgateway. Pass it as the operand, then rerun.",
      );
    }
    const tests = context.lists?.["test"] ?? [];
    if (tests.length === 0) {
      throw new ProofError(NO_TEST);
    }
    const root = await deps.root();
    const reasons = await refusalsOf(tests, "test", deps, root);
    if (reasons.length > 0) {
      throw new ProofError(
        `harness proof rehearse refuses to run ${tests.length} test(s), so none ran: ${reasons.join("; ")}. Remove or change those, then rerun.`,
      );
    }
    const result = await rehearseFlag(
      {
        runner: deps.runner,
        fs: deps.fs,
        env: deps.env,
        throwawayPassword: throwawayPasswordFor,
      },
      { flag, tests, root, at: deps.clock.now() },
    );
    deps.stdout(json ? jsonOf(flag, result) : textOf(flag, result));
    return result.passed ? 0 : 1;
  } catch (error) {
    if (!(error instanceof ProofError)) {
      throw error;
    }
    deps.stderr(
      `${json ? `${JSON.stringify({ error: error.message })}\n` : ""}${error.message}\n`,
    );
    return 1;
  }
}

export const proofRehearseCommand: Command = {
  summary:
    "Rehearses a flag at the head commit: runs its named tests, renders the head with the flag off and compares it with main, renders it on, and writes the evidence record.",
  operand: "flag",
  options: { test: "list" },
  help: proofRehearseHelp,
  run: proofRehearseRun,
};
