import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import type { PollBudget } from "./github-gh.js";
import { readyEvents } from "./github-poll-ready.js";
import { RATE_LIMITED, rateLimited } from "./github-rate.js";
import { pollIndexOf, readPollCursor, writePollCursor } from "./poll-state.js";
import { acquire } from "./poll-lock.js";
import type { Ledger } from "./ledger.js";
import { isTimestamp, type EventInput } from "./schema.js";

export type GithubPollResult =
  | {
      ok: true;
      recorded: number;
      events: EventInput[];
      warnings?: string[];
    }
  | { ok: false; message: string };

const LIMIT = 1000;

const describe = (code: number, stdout: string, stderr: string) => {
  const text = `${stderr}${stdout}`.trim();
  return text === "" ? `exit code ${code}` : `exit code ${code}: ${text}`;
};

export interface Gh {
  runner: Runner;
  refresh(): Promise<void>;
}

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

const when = (value: unknown): string | undefined =>
  typeof value === "string" && isTimestamp(value) ? value : undefined;

const count = (value: unknown): number | undefined =>
  Number.isSafeInteger(value) && (value as number) >= 1
    ? (value as number)
    : undefined;

function closedIssue(raw: Record<string, unknown>): string | undefined {
  const refs = raw["closingIssuesReferences"];
  const first = Array.isArray(refs)
    ? count(asRecord(refs[0])["number"])
    : undefined;
  return first === undefined ? undefined : `#${first}`;
}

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
      const withOpening =
        mergedKind === "pr.merged" && opened !== undefined
          ? { openedAt: opened }
          : {};
      at(mergedKind, merged, `github:${mergedKind}:${number}`, withOpening);
    }
  }
  return out;
}

const ISSUE_EVENT_KINDS = new Map<unknown, EventInput["kind"]>([
  ["labeled", "issue.labelled"],
  ["unlabeled", "issue.unlabelled"],
  ["reopened", "issue.reopened"],
]);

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

interface GithubDeps {
  ledger: Ledger;
  runner: Runner;
  clock: Clock;
  fs: FileSystem;
  repo: string;
  since?: string;
  budget?: PollBudget;
}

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
const MAX_PAGES = 3;

const searchFrom = (field: string, since?: string): string[] =>
  since === undefined ? [] : ["--search", `${field}:>=${since.slice(0, 10)}`];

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
    ...searchFrom("updated", since),
    "--json",
    "number,createdAt,closedAt",
  ]);
  if (typeof issues === "string") {
    return issues;
  }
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
  const index = await pollIndexOf(deps.ledger, deps.fs, deps.clock);
  const have = index.githubIds;
  const since =
    deps.since ??
    index.latestGithub
      .map((e) => e.occurredAt)
      .reduce<string | undefined>(
        (latest, t) =>
          latest === undefined || Date.parse(t) > Date.parse(latest)
            ? t
            : latest,
        undefined,
      );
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
