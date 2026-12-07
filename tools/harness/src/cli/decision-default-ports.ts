import {
  ledgerPageRecord,
  reportPageChecks,
  type DefaultLedger,
  type DefaultResult,
  type PageCheck,
  type PageStateOf,
} from "../decision/index.js";
import { pageStateReader } from "./decision-page-state.js";
import type { Ledger, LedgerEvent } from "../ledger/index.js";
import type { CommandContext, Runner, RunResult } from "../runtime/index.js";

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

export function defaultPageStateOf(runner: Runner, repo: string): PageStateOf {
  return pageStateReader(runner, repo);
}

export function dryRunnerOf(runner: Runner): Runner {
  return {
    run: async (command, args, options) =>
      args.includes("view") || args.includes("list")
        ? runner.run(command, args, options)
        : DONE,
  };
}

export async function reportDefaultPages(
  { deps }: CommandContext,
  dryRun: boolean,
  ledger: Parameters<typeof ledgerPageRecord>[0],
  repo: string,
  results: readonly DefaultResult[],
): Promise<void> {
  const labelled = results.filter((result) => result.labelled === true);
  if (labelled.length === 0) {
    return;
  }
  const pageOf = defaultPageStateOf(deps.runner, repo);
  const checks: PageCheck[] = [];
  for (const result of labelled) {
    checks.push({ issue: result.issue, page: await pageOf(result.issue) });
  }
  await reportPageChecks(
    {
      stderr: (text) => deps.stderr(text),
      ...(dryRun
        ? {}
        : { record: ledgerPageRecord(ledger, deps.clock.now().toISOString()) }),
    },
    "decision default",
    checks,
  );
}
