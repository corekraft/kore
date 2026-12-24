import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import type { PollBudget } from "./github-gh.js";
import { decisionIssues, fromOverturns } from "./github-overturns.js";
import type { GithubPollResult } from "./github-poll.js";
import { readWindowed, type WindowedDeps } from "./github-windowed.js";
import type { Ledger } from "./ledger.js";
import { pollIndexOf, readPollCursor, writePollCursor } from "./poll-state.js";
import { acquire } from "./poll-lock.js";

interface SignalsDeps {
  ledger: Ledger;
  runner: Runner;
  clock: Clock;
  fs: FileSystem;
  repo: string;
  owner: string;
  keep: WindowedDeps["keep"];
  since?: string;
  budget?: PollBudget;
}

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

function overturnsOf(deps: SignalsDeps, issues: number[], after?: number) {
  return fromOverturns(
    {
      runner: deps.budget?.runner("overturns") ?? deps.runner,
      repo: deps.repo,
      owner: deps.owner,
      keep: deps.keep,
    },
    issues,
    after,
  );
}

async function poll(deps: SignalsDeps): Promise<GithubPollResult> {
  const index = await pollIndexOf(deps.ledger, deps.fs, deps.clock);
  const cursor = await readPollCursor(deps.fs, deps.ledger.path);
  const have = index.githubIds;
  const windowed = await readWindowed(
    {
      runner: deps.budget?.runner("windowed") ?? deps.runner,
      clock: deps.clock,
      repo: deps.repo,
      owner: deps.owner,
      keep: deps.keep,
      ...(deps.since === undefined ? {} : { since: deps.since }),
    },
    index.latestGithub,
    have,
    {
      ...(cursor.signals === undefined ? {} : { signals: cursor.signals }),
      ...(cursor.actions === undefined ? {} : { actions: cursor.actions }),
    },
  );
  const overturns = await overturnsOf(
    deps,
    decisionIssues(index.decided),
    cursor.overturns,
  );
  if (typeof windowed === "string") {
    return { ok: false, message: windowed };
  }
  if (typeof overturns === "string") {
    return { ok: false, message: overturns };
  }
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
