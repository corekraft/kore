// The two ports `decision default` reaches its effects through (plan 18, #2264): the ledger, through which it
// reads and appends decision.defaulted, and the runner, which a dry run answers for every write. The command
// builds them here, so a real run and a dry run hand the default the same shape of port, and a dry run
// cannot write through either one.
import type { DefaultLedger } from "../decision/index.js";
import type { Ledger } from "../ledger/index.js";
import type { Runner, RunResult } from "../runtime/index.js";

const DEFAULTED = "decision.defaulted";
const DONE: RunResult = { stdout: "", stderr: "", code: 0 };

/**
 * The ledger a default reads decision.defaulted from and appends it to. A dry run reads the same and appends
 * nothing: its record reports the event as written, so the default's own steps still run to their end.
 */
export function ledgerPortOf(ledger: Ledger, dryRun: boolean): DefaultLedger {
  return {
    recorded: async (number, wouldDefault) => {
      const { events } = await ledger.list({ kind: DEFAULTED });
      return events.some(
        (event) =>
          event.number === number && event.wouldDefault === wouldDefault,
      );
    },
    record: async (event) => {
      if (dryRun) {
        return { ok: true };
      }
      const written = await ledger.record({ kind: DEFAULTED, ...event });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
}

/**
 * The runner a dry run hands the default. A read (a gh call that views or lists) goes through, so the run
 * sees what is on GitHub; any other call is answered as done without running, so nothing is written.
 */
export function dryRunnerOf(runner: Runner): Runner {
  return {
    run: async (command, args, options) =>
      args.includes("view") || args.includes("list")
        ? runner.run(command, args, options)
        : DONE,
  };
}
