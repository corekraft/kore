import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import type { PollBudget } from "./github-gh.js";
import { readyEvents } from "./github-poll-ready.js";
import { RATE_LIMITED, rateLimited } from "./github-rate.js";
import { readPollCursor, writePollCursor } from "./poll-cursor.js";
import { acquire } from "./poll-lock.js";
import type { Ledger } from "./ledger.js";
import { isTimestamp, type EventInput } from "./schema.js";

export type GithubPollResult =
  | {
      ok: true;
      recorded: number;
      events: EventInput[];
      /** What a listing read only in part says it did not reach; the poll still succeeds. */
      warnings?: string[];
    }
  | { ok: false; message: string };

const LIMIT = 1000;

const describe = (code: number, stdout: string, stderr: string) => {
  const text = `${stderr}${stdout}`.trim();
  return text === "" ? `exit code ${code}` : `exit code ${code}: ${text}`;
};

/** What every `gh` query needs: the runner, and a hook to keep the poll's lock fresh. */
export interface Gh {
  runner: Runner;
  refresh(): Promise<void>;
}

/**
 * Runs one `gh` query and returns its JSON array of objects, or a message
 * naming what failed. Anything but a list of objects is refused, so a changed
 * `gh` output cannot be half-read. The lock is refreshed after every call.
 */
async function query(
  gh: Gh,
  what: string,
  args: string[],
): Promise<Record<string, unknown>[] | string> {
  const found = await gh.runner.run("gh", args);
  await gh.refresh();
  if (found.code !== 0) {
    if (RATE_LIMITED.test(`${found.stderr}${found.stdout}`)) {
      return rateLimited(gh, what);
    }
    return `gh ${what} failed: ${describe(found.code, found.stdout, found.stderr)}. Is gh installed and logged in (gh auth status)?`;
  }
  let value: unknown;
  try {
    value = JSON.parse(found.stdout);
  } catch {
    return `gh ${what} did not print JSON. Run it by hand and check the gh version.`;
  }
  const isObject = (v: unknown) =>
    typeof v === "object" && v !== null && !Array.isArray(v);
  return Array.isArray(value) && value.every(isObject)
    ? (value as Record<string, unknown>[])
    : `gh ${what} did not print a JSON list of objects; the gh version may have changed its output.`;
}

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};

/** GitHub times come as `2026-01-02T03:04:05Z`; anything else is not trusted. */
const when = (value: unknown): string | undefined =>
  typeof value === "string" && isTimestamp(value) ? value : undefined;

const count = (value: unknown): number | undefined =>
  Number.isSafeInteger(value) && (value as number) >= 1
    ? (value as number)
    : undefined;

/**
 * The idea a PR belongs to: the first issue GitHub says it closes (`Closes #n`),
 * keyed like the issue's own events (`#n`). Issues carry no such field.
 */
function closedIssue(raw: Record<string, unknown>): string | undefined {
  const refs = raw["closingIssuesReferences"];
  const first = Array.isArray(refs)
    ? count(asRecord(refs[0])["number"])
    : undefined;
  return first === undefined ? undefined : `#${first}`;
}

/** Only identifiers, labels, numbers and times are copied: never a title or body. */
function fromItems(
  items: unknown[],
  openedKind: "issue.opened" | "pr.opened",
  mergedKind?: "pr.merged" | "issue.closed",
  mergedField = "mergedAt",
): EventInput[] {
  const out: EventInput[] = [];
  for (const item of items) {
    const raw = asRecord(item);
    const number = count(raw["number"]);
    const opened = when(raw["createdAt"]);
    const merged = when(raw[mergedField]);
    if (number === undefined) {
      continue;
    }
    const idea = closedIssue(raw);
    const at = (
      kind: EventInput["kind"],
      occurredAt: string,
      id: string,
      extra: Partial<EventInput> = {},
    ) =>
      out.push({
        id,
        source: "github",
        kind,
        occurredAt,
        number,
        ...(idea === undefined ? {} : { idea }),
        ...extra,
      });
    if (opened !== undefined) {
      at(openedKind, opened, `github:${openedKind}:${number}`);
    }
    if (mergedKind !== undefined && merged !== undefined) {
      // A merge carries when its pull request opened, for the lead-time fallback (#830).
      const withOpening =
        mergedKind === "pr.merged" && opened !== undefined
          ? { openedAt: opened }
          : {};
      at(mergedKind, merged, `github:${mergedKind}:${number}`, withOpening);
    }
  }
  return out;
}

/** GitHub's issue event names, each with the kind the poll records it as. */
const ISSUE_EVENT_KINDS = new Map<unknown, EventInput["kind"]>([
  ["labeled", "issue.labelled"],
  ["unlabeled", "issue.unlabelled"],
  ["reopened", "issue.reopened"],
]);

/**
 * Labels added and removed, and issues reopened. The id is GitHub's own event
 * id, so a removal or a reopen gets the same id on every poll and re-polling
 * appends nothing. A reopen names no label.
 */
function fromIssueEvents(items: unknown[]): EventInput[] {
  const out: EventInput[] = [];
  for (const raw of items.map(asRecord)) {
    const id = count(raw["id"]);
    const number = count(asRecord(raw["issue"])["number"]);
    const occurredAt = when(raw["created_at"]);
    const label = asRecord(raw["label"])["name"];
    const kind = ISSUE_EVENT_KINDS.get(raw["event"]);
    if (
      kind !== undefined &&
      id !== undefined &&
      number !== undefined &&
      occurredAt !== undefined &&
      (kind === "issue.reopened" || typeof label === "string")
    ) {
      out.push({
        id: `github:${kind}:${id}`,
        source: "github",
        kind,
        occurredAt,
        number,
        ...(typeof label === "string" ? { label } : {}),
      });
    }
  }
  return out;
}

/** What a records poll needs. `budget`, when given, bounds its `gh` calls (#2517). */
interface GithubDeps {
  ledger: Ledger;
  runner: Runner;
  clock: Clock;
  fs: FileSystem;
  repo: string;
  since?: string;
  budget?: PollBudget;
}

/**
 * Lists issues, label events and PRs through `gh` and appends the ones at or
 * after `since` (default: the latest recorded GitHub event) that the ledger
 * does not already hold, then the issue.ready events of open ready-for-agent
 * issues with no open blocker. Each id is derived from GitHub's own number or
 * event id, so re-polling appends nothing; `occurredAt` is GitHub's timestamp. Only
 * identifiers, labels, numbers and times are stored. The poll holds a lock file
 * beside the ledger so concurrent pollers cannot append the same events.
 *
 * Under a request budget (#2517) the listings spend its windowed share and the
 * ready pass its ready share. A listing refused by a spent share rejects with
 * BudgetSpent and nothing is recorded. The ready pass reads one lap of issues
 * in steps, resuming where the poll cursor says the last poll stopped.
 */
export async function pollGithub(deps: GithubDeps): Promise<GithubPollResult> {
  const held = await acquire(deps.fs, deps.clock, `${deps.ledger.path}.lock`);
  if (!held.ok) {
    return { ok: false, message: held.message };
  }
  try {
    return await poll(deps, () => held.refresh());
  } finally {
    await held.release();
  }
}

interface Fetched {
  issues: Record<string, unknown>[];
  prs: Record<string, unknown>[];
  events: Record<string, unknown>[];
}

const PAGE = 100;
/** The events API serves at most 300 events: three pages. */
const MAX_PAGES = 3;

/** The day of `since`: gh search takes dates, and ids make the extra hours harmless. */
const searchFrom = (field: string, since?: string): string[] =>
  since === undefined ? [] : ["--search", `${field}:>=${since.slice(0, 10)}`];

/**
 * Label events, newest first, one page per call, stopping at a short page or
 * at the first page whose oldest event is before `since`.
 */
async function fetchEvents(
  gh: Gh,
  repo: string,
  since?: string,
): Promise<Record<string, unknown>[] | string> {
  const events: Record<string, unknown>[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const got = await query(gh, "api issues/events", [
      "api",
      `repos/${repo}/issues/events?per_page=${PAGE}&page=${page}`,
    ]);
    if (typeof got === "string") {
      return got;
    }
    events.push(...got);
    const oldest = when(got.at(-1)?.["created_at"]);
    const older =
      since !== undefined &&
      oldest !== undefined &&
      Date.parse(oldest) < Date.parse(since);
    if (got.length < PAGE || older) {
      break;
    }
  }
  return events;
}

/** Every `gh` listing the poll needs, bounded by `since`, or the message of the first that failed. */
async function fetchAll(
  gh: Gh,
  repo: string,
  since?: string,
): Promise<Fetched | string> {
  const flag = ["--repo", repo];
  const list = ["--state", "all", "--limit", String(LIMIT)];
  const issues = await query(gh, "issue list", [
    "issue",
    "list",
    ...flag,
    ...list,
    // Updated, not created: an issue opened long ago and closed since must appear.
    ...searchFrom("updated", since),
    "--json",
    "number,createdAt,closedAt",
  ]);
  if (typeof issues === "string") {
    return issues;
  }
  // Updated, not created: a PR opened long ago and merged since must appear.
  const prs = await query(gh, "pr list", [
    "pr",
    "list",
    ...flag,
    ...list,
    ...searchFrom("updated", since),
    "--json",
    "number,createdAt,mergedAt,closingIssuesReferences",
  ]);
  if (typeof prs === "string") {
    return prs;
  }
  const events = await fetchEvents(gh, repo, since);
  if (typeof events === "string") {
    return events;
  }
  if ([issues, prs].some((a) => a.length >= LIMIT)) {
    return `gh returned ${LIMIT} issues or PRs, the most one poll lists, so some may be missing. Pass a later --since, or raise LIMIT in github-poll.ts.`;
  }
  return { issues, prs, events };
}

async function poll(
  deps: GithubDeps,
  refresh: () => Promise<void>,
): Promise<GithubPollResult> {
  const { events: known } = await deps.ledger.list({ source: "github" });
  const have = new Set(known.map((e) => e.id));
  const since =
    deps.since ??
    known
      .map((e) => e.occurredAt)
      .reduce<string | undefined>(
        (latest, t) =>
          latest === undefined || Date.parse(t) > Date.parse(latest)
            ? t
            : latest,
        undefined,
      );
  // A spent windowed share rejects here, before anything is recorded: the listings share one `since`.
  const fetched = await fetchAll(
    { runner: deps.budget?.runner("windowed") ?? deps.runner, refresh },
    deps.repo,
    since,
  );
  if (typeof fetched === "string") {
    return { ok: false, message: fetched };
  }
  const cursor = await readPollCursor(deps.fs, deps.ledger.path);
  const ready = await readyEvents(
    deps.budget?.runner("ready") ?? deps.runner,
    refresh,
    deps.repo,
    cursor.ready,
  );
  if (typeof ready === "string") {
    return { ok: false, message: ready };
  }
  // `since` only bounded the fetch above: the ids alone decide what is new.
  const planned = [
    ...fromItems(fetched.issues, "issue.opened", "issue.closed", "closedAt"),
    ...fromItems(fetched.prs, "pr.opened", "pr.merged"),
    ...fromIssueEvents(fetched.events),
    ...ready.events,
  ]
    .filter((e) => !have.has(e.id ?? ""))
    .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
  for (const input of planned) {
    const result = await deps.ledger.record(input);
    if (!result.ok) {
      return { ok: false, message: result.message };
    }
  }
  // Only once the lap's events are recorded, so a failed record re-reads them next poll.
  if (ready.resume !== cursor.ready) {
    await writePollCursor(deps.fs, deps.ledger.path, { ready: ready.resume });
  }
  return {
    ok: true,
    recorded: planned.length,
    events: planned,
    ...(ready.warning === undefined ? {} : { warnings: [ready.warning] }),
  };
}
