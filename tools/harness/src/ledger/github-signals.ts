import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import type { PollBudget } from "./github-gh.js";
import { decisionIssues, fromOverturns } from "./github-overturns.js";
import type { GithubPollResult } from "./github-poll.js";
import { readWindowed } from "./github-windowed.js";
import type { Ledger } from "./ledger.js";
import { readPollCursor, writePollCursor } from "./poll-cursor.js";
import { acquire } from "./poll-lock.js";

/**
 * The outcome signals agents do not write: how GitHub's own workflow runs
 * concluded (first attempts of runs GitHub started), which commits landed on
 * main as reverts, when the owner login acted, and the owner's replies to
 * advisor decisions. Only numbers, conclusions and times are kept: never a
 * title, body, message or login. `owner.action` trusts the login, which agents
 * share until #336.
 */

/** What a signals poll needs. `budget`, when given, bounds its `gh` calls (#2517). */
interface SignalsDeps {
  ledger: Ledger;
  runner: Runner;
  clock: Clock;
  fs: FileSystem;
  repo: string;
  owner: string;
  since?: string;
  budget?: PollBudget;
}

/**
 * Appends ci.main, ci.nightly, main.revert, owner.action, advisor.overturned,
 * decision.overturned and evidence.verdict events that the ledger does not hold. Ids come from GitHub's own run, commit,
 * comment, event and review ids, so re-polling appends nothing. `since` bounds
 * what is fetched, but never later than a day before the latest recorded
 * signal. A run or commit listing that cannot reach back that far fails the
 * poll instead of recording part of it; an owner-action listing records what it
 * read and its warning is returned with the result. `owner` is the one login
 * whose actions are kept.
 *
 * Under a request budget (#2517) the runs, commits and owner actions spend its
 * windowed share and the decided issues its overturns share. A window longer
 * than two days is read a day at a time, oldest first, and the decided issues
 * one lap at a time; each keeps where it stopped in the poll cursor, written
 * only after what it read is recorded, so the next poll goes on from there.
 * The owner's actions keep their own start there when the share ran out before
 * them, since the runs recorded meanwhile move the window start on.
 */
export async function pollSignals(
  deps: SignalsDeps,
): Promise<GithubPollResult> {
  const held = await acquire(
    deps.fs,
    deps.clock,
    `${deps.ledger.path}.signals.lock`,
  );
  if (!held.ok) {
    return { ok: false, message: held.message };
  }
  try {
    return await poll(deps);
  } finally {
    await held.release();
  }
}

/**
 * The decisions the overturns pass reads: each decision.made, and each decision.defaulted a default
 * recorded when it closed its decision. An audit's would-default closed nothing, so it is left out.
 */
async function decidedEvents(ledger: Ledger) {
  const made = await ledger.list({ kind: "decision.made" });
  const defaulted = await ledger.list({ kind: "decision.defaulted" });
  return [
    ...made.events,
    ...defaulted.events.filter((e) => e.wouldDefault !== true),
  ];
}

async function poll(deps: SignalsDeps): Promise<GithubPollResult> {
  const { events: known } = await deps.ledger.list({ source: "github" });
  // The decisions name the issues to read: a decision may be older than the window.
  const decided = await decidedEvents(deps.ledger);
  const cursor = await readPollCursor(deps.fs, deps.ledger.path);
  const have = new Set(known.map((e) => e.id));
  const windowed = await readWindowed(
    {
      runner: deps.budget?.runner("windowed") ?? deps.runner,
      clock: deps.clock,
      repo: deps.repo,
      owner: deps.owner,
      ...(deps.since === undefined ? {} : { since: deps.since }),
    },
    known,
    have,
    {
      ...(cursor.signals === undefined ? {} : { signals: cursor.signals }),
      ...(cursor.actions === undefined ? {} : { actions: cursor.actions }),
    },
  );
  const overturns = await fromOverturns(
    deps.budget?.runner("overturns") ?? deps.runner,
    deps.repo,
    deps.owner,
    decisionIssues(decided),
    cursor.overturns,
  );
  if (typeof windowed === "string") {
    return { ok: false, message: windowed };
  }
  if (typeof overturns === "string") {
    return { ok: false, message: overturns };
  }
  // Two days of a catch-up share the instant between them, so a run there is listed twice.
  const listed = new Map(
    [...windowed.events, ...overturns.events].map((e) => [e.id, e]),
  );
  const planned = [...listed.values()]
    .filter((e) => !have.has(e.id ?? ""))
    .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
  for (const input of planned) {
    const result = await deps.ledger.record(input);
    if (!result.ok) {
      return { ok: false, message: result.message };
    }
  }
  const moved = {
    ...(windowed.through === cursor.signals
      ? {}
      : { signals: windowed.through }),
    ...(windowed.actionsFrom === cursor.actions
      ? {}
      : { actions: windowed.actionsFrom }),
    ...(overturns.resume === cursor.overturns
      ? {}
      : { overturns: overturns.resume }),
  };
  if (Object.keys(moved).length > 0) {
    await writePollCursor(deps.fs, deps.ledger.path, moved);
  }
  const warnings = [
    ...windowed.warnings,
    ...(overturns.warning === undefined ? [] : [overturns.warning]),
  ];
  return {
    ok: true,
    recorded: planned.length,
    events: planned,
    ...(warnings.length === 0 ? {} : { warnings }),
  };
}
