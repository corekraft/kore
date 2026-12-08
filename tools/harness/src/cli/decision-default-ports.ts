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

export { START_ADVISORS, startAdvisors } from "./decision-default-advisors.js";

const DEFAULTED = "decision.defaulted";
const ROUTED = "decision.routed";
const MONEY_SCREEN = "money-screen";
const DONE: RunResult = { stdout: "", stderr: "", code: 0 };

export function ledgerPortOf(ledger: Ledger, dryRun: boolean): DefaultLedger {
  let defaulted: Promise<LedgerEvent[]> | undefined;
  const known = () => {
    defaulted ??= ledger.listOfKind(DEFAULTED);
    return defaulted;
  };
  let routed: Promise<LedgerEvent[]> | undefined;
  const routes = () => {
    routed ??= ledger.listOfKind(ROUTED);
    return routed;
  };
  return {
    held: async (number) =>
      (await routes()).some(
        (event) =>
          event.number === number &&
          event.route === "owner" &&
          event.signal === MONEY_SCREEN,
      ),
    hold: async (event) => {
      if (dryRun) {
        return { ok: true };
      }
      const seen = await routes();
      const written = await ledger.record({
        kind: ROUTED,
        source: "claude",
        occurredAt: event.occurredAt,
        number: event.number,
        label: event.label,
        route: "owner",
        signal: MONEY_SCREEN,
      });
      if (!written.ok) {
        return { ok: false, message: written.message };
      }
      seen.push(written.event);
      return { ok: true };
    },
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
