import { join } from "node:path";
import { cliBuilt, KORE_CLI } from "../judge/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import type { LedgerCopy } from "../ledger/index.js";

export const KORE_LEDGER_COPY = ["backup", "ledger-copy"] as const;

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
        ],
        { cwd: root, input: ledger },
      );
      if (done.code !== 0) {
        throw new CommandError(
          `${command} exited ${done.code}: ${done.stderr.trim() || "no message on stderr"}; the stage ledger was not copied. Fix the cause named above, then rerun harness ledger copy`,
        );
      }
    },
  };
}
