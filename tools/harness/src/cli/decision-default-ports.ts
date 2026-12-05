import type { DefaultLedger } from "../decision/index.js";
import type { Ledger } from "../ledger/index.js";
import type { Runner, RunResult } from "../runtime/index.js";

const DEFAULTED = "decision.defaulted";
const DONE: RunResult = { stdout: "", stderr: "", code: 0 };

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
      const written = await ledger.record({
        kind: DEFAULTED,
        source: "claude",
        ...event,
      });
      return written.ok
        ? { ok: true }
        : { ok: false, message: written.message };
    },
  };
}

export function dryRunnerOf(runner: Runner): Runner {
  return {
    run: async (command, args, options) =>
      args.includes("view") || args.includes("list")
        ? runner.run(command, args, options)
        : DONE,
  };
}
