import type { DefaultLedger } from "../decision/index.js";
import type { Ledger, LedgerEvent } from "../ledger/index.js";
import type { Runner, RunResult } from "../runtime/index.js";

const DEFAULTED = "decision.defaulted";
const DONE: RunResult = { stdout: "", stderr: "", code: 0 };

export function ledgerPortOf(ledger: Ledger, dryRun: boolean): DefaultLedger {
  let defaulted: Promise<LedgerEvent[]> | undefined;
  const known = () => {
    defaulted ??= ledger.listOfKind(DEFAULTED);
    return defaulted;
  };
  return {
    recorded: async (number, wouldDefault) =>
      (await known()).some(
        (event) =>
          event.number === number && event.wouldDefault === wouldDefault,
      ),
    record: async (event) => {
      if (dryRun) {
        return { ok: true };
      }
      const seen = await known();
      const written = await ledger.record({
        kind: DEFAULTED,
        source: "claude",
        ...event,
      });
      if (!written.ok) {
        return { ok: false, message: written.message };
      }
      seen.push(written.event);
      return { ok: true };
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
