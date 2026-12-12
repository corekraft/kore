import { join } from "node:path";
import type { Clock, FileSystem, Runner } from "../runtime/index.js";
import { checkOutcome, type CheckOutcome } from "./check-outcome.js";
import { repositoryGraphql, type Raw } from "./github-graphql.js";
import { acquire } from "./poll-lock.js";

const SELECTION = `pulls: pullRequests(first: 100, states: OPEN) { totalCount nodes { number headRefOid mergeable reviewDecision labels(first: 50) { nodes { name } } commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) { totalCount nodes { ... on CheckRun { name status conclusion detailsUrl } ... on StatusContext { context state targetUrl } } } } } } } } }
ready: issues(first: 100, states: OPEN, labels: ["ready-for-agent"]) { totalCount nodes { number title labels(first: 50) { nodes { name } } } }`;

export interface CachedCheck {
  name: string;
  outcome: CheckOutcome;
  url: string;
}

export interface CachedPull {
  number: number;
  head: string;
  mergeable: string;
  reviewDecision: string | null;
  checks: string | null;
  checkRuns: CachedCheck[];
  labels: string[];
}

export interface CachedIssue {
  number: number;
  title: string;
  labels: string[];
}

export interface ReadCache {
  polledAt: string;
  repo: string;
  pulls: CachedPull[];
  readyIssues: CachedIssue[];
}

export type PollReadCache =
  { ok: true; cache: ReadCache } | { ok: false; message: string };

export interface ReadCacheDeps {
  runner: Runner;
  clock: Clock;
  fs: FileSystem;
  repo: string;
  path: string;
}

export const readCachePath = (root: string): string =>
  join(root, ".kore", "state", "github-read-cache.json");

export const pollAttemptPath = (path: string): string => `${path}.last-request`;

const GAP_MS = 10_000;

async function waitForGap(deps: ReadCacheDeps): Promise<void> {
  const stamp = pollAttemptPath(deps.path);
  if (await deps.fs.exists(stamp)) {
    const last = Date.parse((await deps.fs.readFile(stamp)).trim());
    const wait = Math.min(GAP_MS, last + GAP_MS - deps.clock.now().getTime());
    if (wait > 0) {
      await deps.clock.sleep(wait);
    }
  }
  await deps.fs.writeFile(stamp, `${deps.clock.now().toISOString()}\n`);
}

const rec = (value: unknown): Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Raw)
    : {};

const items = (value: unknown): Raw[] =>
  (Array.isArray(value) ? value : []).map(rec);

const names = (labels: unknown): string[] =>
  items(rec(labels)["nodes"]).map((node) => String(node["name"]));

const rollupOf = (raw: Raw): Raw => {
  const last = items(rec(raw["commits"])["nodes"]).at(0);
  return rec(rec(last?.["commit"])["statusCheckRollup"]);
};

const checksOf = (raw: Raw): string | null => {
  const state = rollupOf(raw)["state"];
  return typeof state === "string" ? state : null;
};

const checkRunOf = (node: Raw): CachedCheck | undefined => {
  const name = node["name"] ?? node["context"];
  const url = node["detailsUrl"] ?? node["targetUrl"];
  return typeof name === "string"
    ? {
        name,
        outcome: checkOutcome(node),
        url: typeof url === "string" ? url : "",
      }
    : undefined;
};

const checkRunsOf = (
  raw: Raw,
  number: number,
): CachedCheck[] | string | undefined => {
  const contexts = rec(rollupOf(raw)["contexts"]);
  const nodes = items(contexts["nodes"]);
  const total = contexts["totalCount"];
  if (typeof total === "number" && total > nodes.length) {
    return `PR #${number} has ${total} checks, but the read returned ${nodes.length}, so the cache would miss some and is not written. Split the read in github-read-cache.ts into pages, then rerun.`;
  }
  const out: CachedCheck[] = [];
  for (const node of nodes) {
    const check = checkRunOf(node);
    if (check === undefined) {
      return undefined;
    }
    out.push(check);
  }
  return out;
};

const pullOf = (raw: Raw): CachedPull | string | undefined => {
  const { number, headRefOid: head, mergeable, reviewDecision } = raw;
  if (
    typeof number !== "number" ||
    !Number.isSafeInteger(number) ||
    typeof head !== "string"
  ) {
    return undefined;
  }
  if (typeof mergeable !== "string") {
    return undefined;
  }
  const checkRuns = checkRunsOf(raw, number);
  if (checkRuns === undefined || typeof checkRuns === "string") {
    return checkRuns;
  }
  const review = typeof reviewDecision === "string" ? reviewDecision : null;
  return {
    number,
    head,
    mergeable,
    reviewDecision: review,
    checks: checksOf(raw),
    checkRuns,
    labels: names(raw["labels"]),
  };
};

const issueOf = ({ number, title, ...raw }: Raw): CachedIssue | undefined =>
  Number.isSafeInteger(number) && typeof title === "string"
    ? { number: number as number, title, labels: names(raw["labels"]) }
    : undefined;

function readList<T>(
  connection: unknown,
  what: string,
  parse: (raw: Raw) => T | string | undefined,
): T[] | string {
  const { totalCount, nodes } = rec(connection);
  if (typeof totalCount !== "number" || !Array.isArray(nodes)) {
    return `GitHub's read of ${what} had no count or node list, so the cache is not written. Rerun the poll; if it repeats, check gh auth status.`;
  }
  const raws = items(nodes);
  if (totalCount > raws.length) {
    return `GitHub holds ${totalCount} ${what}, but the read returned ${raws.length}, so the cache would miss some and is not written. Split the read in github-read-cache.ts into pages, then rerun.`;
  }
  const out: T[] = [];
  for (const raw of raws) {
    const item = parse(raw);
    if (typeof item === "string") {
      return item;
    }
    if (item === undefined) {
      return `GitHub's read of ${what} printed an entry with no number or field the cache needs, so the cache is not written. Rerun the poll; if it repeats, check gh auth status.`;
    }
    out.push(item);
  }
  return out;
}

export async function pollReadCache(
  deps: ReadCacheDeps,
): Promise<PollReadCache> {
  const held = await acquire(deps.fs, deps.clock, `${deps.path}.lock`);
  if (!held.ok) {
    return { ok: false, message: held.message };
  }
  try {
    await waitForGap(deps);
    const polledAt = deps.clock.now().toISOString();
    const got = await repositoryGraphql(
      deps.runner,
      "read of open pull requests and ready issues",
      deps.repo,
      SELECTION,
    );
    if (typeof got === "string") {
      return { ok: false, message: got };
    }
    const pulls = readList(got["pulls"], "open pull requests", pullOf);
    const readyIssues = readList(got["ready"], "ready issues", issueOf);
    if (typeof pulls === "string") {
      return { ok: false, message: pulls };
    }
    if (typeof readyIssues === "string") {
      return { ok: false, message: readyIssues };
    }
    const cache: ReadCache = { polledAt, repo: deps.repo, pulls, readyIssues };
    await deps.fs.writeFile(deps.path, `${JSON.stringify(cache, null, 2)}\n`);
    return { ok: true, cache };
  } finally {
    await held.release();
  }
}
