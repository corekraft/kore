// One poll of GitHub for `ledger poll-github`, run once or on each period of --every (#2408).
import {
  BudgetSpent,
  pollBudget,
  pollGithub,
  underReserve,
  type GithubPollResult,
  type Ledger,
} from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { pollOutcomeSignals } from "./poll-helpers.js";

const listingsSpent = (spent: BudgetSpent) =>
  `The windowed share of the poll's gh request budget (${spent.limit} calls) ran out before the issue, pull request and label event listings finished, so this poll recorded nothing. The next poll lists them again from the same start.`;

/**
 * One poll: GitHub's records, then the outcome signals. It writes no freshness stamp: only the
 * scheduled loop stamps the ledger (#2459), so a session start's own poll never makes the next
 * session start skip its poll.
 *
 * Every lane shares one login's GitHub quota (#2517). A poll whose rate check finds the quota
 * under its reserve lists and records nothing, and succeeds with the reason and the reset time
 * as its warning. Otherwise both halves share one request budget, each pass on its fixed share.
 */
export async function pollOnce(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  since: string | undefined,
) {
  const { runner, clock, fs } = context.deps;
  const reserve = await underReserve(runner);
  if (reserve !== undefined) {
    return { ok: true as const, events: [], warnings: [reserve] };
  }
  const budget = pollBudget(runner);
  let records: GithubPollResult;
  try {
    records = await pollGithub({
      ledger,
      runner,
      clock,
      fs,
      repo,
      budget,
      ...(since === undefined ? {} : { since }),
    });
  } catch (error) {
    if (!(error instanceof BudgetSpent)) {
      throw error;
    }
    // The signals are skipped too: what they record would move the records' start past what they did not list.
    return { ok: true as const, events: [], warnings: [listingsSpent(error)] };
  }
  if (!records.ok) {
    return { ok: false as const, message: records.message, field: "github" };
  }
  const signals = await pollOutcomeSignals(context, ledger, repo, budget);
  if (!signals.ok) {
    return {
      ok: false as const,
      message: signals.message,
      field: signals.field,
    };
  }
  const warnings = [...(records.warnings ?? []), ...(signals.warnings ?? [])];
  return {
    ok: true as const,
    events: [...records.events, ...signals.events],
    ...(warnings.length === 0 ? {} : { warnings }),
  };
}
