// One poll of GitHub for `ledger poll-github`, run once or on each period of --every (#2408).
import { pollGithub, type Ledger } from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { pollOutcomeSignals } from "./poll-helpers.js";

/**
 * One poll: GitHub's records, then the outcome signals. It writes no freshness stamp: only the
 * scheduled loop stamps the ledger (#2459), so a session start's own poll never makes the next
 * session start skip its poll.
 */
export async function pollOnce(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  since: string | undefined,
) {
  const { runner, clock, fs } = context.deps;
  const records = await pollGithub({
    ledger,
    runner,
    clock,
    fs,
    repo,
    ...(since === undefined ? {} : { since }),
  });
  if (!records.ok) {
    return { ok: false as const, message: records.message, field: "github" };
  }
  const signals = await pollOutcomeSignals(context, ledger, repo);
  if (!signals.ok) {
    return {
      ok: false as const,
      message: signals.message,
      field: signals.field,
    };
  }
  return {
    ok: true as const,
    events: [...records.events, ...signals.events],
    ...(signals.warnings === undefined ? {} : { warnings: signals.warnings }),
  };
}
