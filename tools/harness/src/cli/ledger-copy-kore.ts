import { join } from "node:path";
import { cliBuilt, KORE_CLI } from "../judge/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import type { LedgerCopy, StageLedgerCopy } from "../ledger/index.js";

export const KORE_LEDGER_COPY = ["backup", "ledger-copy"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function outcomeOf(
  stdout: string,
  command: string,
  environment: string,
): StageLedgerCopy {
  let report: unknown;
  try {
    report = JSON.parse(stdout);
  } catch {
    report = undefined;
  }
  if (isRecord(report) && report["status"] === "copied") {
    const warning = report["warning"];
    return typeof warning === "string"
      ? { status: "copied", warning }
      : { status: "copied" };
  }
  if (
    isRecord(report) &&
    report["status"] === "skipped" &&
    typeof report["message"] === "string"
  ) {
    return { status: "skipped", message: report["message"] };
  }
  throw new CommandError(
    `${command} printed no readable copy report on stdout, so this run cannot tell whether the copy was stored; check the stage ledger objects in the ${environment} backup target, then rerun harness ledger copy`,
  );
}

export function koreLedgerCopy(
  runner: Runner,
  root: string,
  environment: string,
): LedgerCopy {
  const command = `kore ${KORE_LEDGER_COPY.join(" ")} --environment ${environment}`;
  return {
    async copy(ledger) {
      if (!(await cliBuilt(root))) {
        throw new CommandError(
          `kore is not built in ${root} (${KORE_CLI} is missing); the stage ledger copy runs ${command}, so build kore with npm --prefix tools/kore run build, then rerun harness ledger copy`,
        );
      }
      const done = await runner.run(
        "node",
        [
          join(root, KORE_CLI),
          ...KORE_LEDGER_COPY,
          "--environment",
          environment,
          "--json",
        ],
        { cwd: root, input: ledger },
      );
      if (done.code !== 0) {
        throw new CommandError(
          `${command} exited ${done.code}: ${done.stderr.trim() || "no message on stderr"}; the stage ledger was not copied. Fix the cause named above, then rerun harness ledger copy`,
        );
      }
      return outcomeOf(done.stdout, command, environment);
    },
  };
}
