import {
  renderTwoWayDigest,
  twoWayDigestFalls,
  twoWayDigestItems,
  type DigestDefault,
  type DigestPull,
  type DigestSource,
  type TwoWayDigest,
} from "../decision/index.js";
import {
  revertedChanges,
  type MainCommit,
  type MergedPull,
} from "../flow/index.js";
import {
  ghJson,
  ghList,
  ghPagesUpTo,
  type Ledger,
  type LedgerEvent,
} from "../ledger/index.js";
import type { CommandContext } from "../runtime/index.js";
import { readFalls } from "./decision-two-way-digest-falls.js";

const PR_LIMIT = 1000;
const DAY_MS = 86_400_000;
const PR_FIELDS =
  "number,title,body,labels,mergedAt,mergeCommit,headRefOid,reviews,comments";

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
export const obj = (value: unknown): Obj => (isObj(value) ? value : {});
export const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map(obj) : [];
const names = (value: unknown): string[] =>
  entries(value)
    .map((label) => text(label["name"]))
    .filter((name) => name !== "");

async function readDefaults(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  since: string,
): Promise<DigestDefault[] | string> {
  const defaulted = (
    await ledger.listOfKind("decision.defaulted", {
      since: `${since}T00:00:00Z`,
    })
  ).filter(
    (event): event is LedgerEvent & { number: number } =>
      event.wouldDefault !== true && event.number !== undefined,
  );
  const overturned = await ledger.listOfKind("decision.overturned");
  const out: DigestDefault[] = [];
  for (const event of defaulted) {
    const issue = await ghJson(context.deps.runner, "issue view", [
      "issue",
      "view",
      String(event.number),
      "--repo",
      repo,
      "--json",
      "title,labels",
    ]);
    if (typeof issue === "string") {
      return issue;
    }
    const at = Date.parse(event.occurredAt);
    out.push({
      number: event.number,
      title: text(obj(issue)["title"]),
      labels: names(obj(issue)["labels"]),
      defaultedAt: event.occurredAt,
      overturned: overturned.some(
        (each) =>
          each.number === event.number && Date.parse(each.occurredAt) >= at,
      ),
    });
  }
  return out;
}

function pullOf(raw: Obj): { pull: DigestPull; merged: MergedPull } {
  const number = Number(raw["number"]);
  const mergedAt = text(raw["mergedAt"]);
  const oid = text(obj(raw["mergeCommit"])["oid"]);
  return {
    pull: {
      number,
      title: text(raw["title"]),
      body: text(raw["body"]),
      labels: names(raw["labels"]),
      mergedAt,
      head: text(raw["headRefOid"]),
      reviews: entries(raw["reviews"]).map((review) => ({
        author: text(obj(review["author"])["login"]),
        state: text(review["state"]),
        at: text(review["submittedAt"]),
      })),
      comments: entries(raw["comments"]).map((comment) => ({
        author: text(obj(comment["author"])["login"]),
        body: text(comment["body"]),
        at: text(comment["createdAt"]),
      })),
    },
    merged:
      oid === ""
        ? { number, mergedAt }
        : { number, mergedAt, mergeCommit: oid },
  };
}

const dayMs = (day: string): number => Date.parse(`${day}T00:00:00Z`);
const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

async function listMergedBetween(
  context: CommandContext,
  repo: string,
  from: string,
  to: string,
  hint: string,
): Promise<Obj[] | string> {
  const listed = await ghList(context.deps.runner, "pr list", [
    "pr",
    "list",
    "--repo",
    repo,
    "--state",
    "merged",
    "--search",
    `merged:${from}..${to}`,
    "--limit",
    String(PR_LIMIT),
    "--json",
    PR_FIELDS,
  ]);
  if (typeof listed === "string" || listed.length < PR_LIMIT) {
    return listed;
  }
  if (from === to) {
    return `gh pr list printed ${PR_LIMIT} merged pull requests on ${from}, the most one listing reads, so some would be missing. ${hint}`;
  }
  const halfDays = Math.floor((dayMs(to) - dayMs(from)) / DAY_MS / 2);
  const middle = dayOf(dayMs(from) + halfDays * DAY_MS);
  const earlier = await listMergedBetween(context, repo, from, middle, hint);
  if (typeof earlier === "string") {
    return earlier;
  }
  const next = dayOf(dayMs(middle) + DAY_MS);
  const later = await listMergedBetween(context, repo, next, to, hint);
  if (typeof later === "string") {
    return later;
  }
  return [...earlier, ...later];
}

async function readPulls(
  context: CommandContext,
  repo: string,
  since: string,
  hint: string,
): Promise<{ pulls: DigestPull[]; merged: MergedPull[] } | string> {
  const today = dayOf(context.deps.clock.now().getTime());
  const listed = await listMergedBetween(context, repo, since, today, hint);
  if (typeof listed === "string") {
    return listed;
  }
  const read = listed.map(pullOf);
  return {
    pulls: read.map((each) => each.pull),
    merged: read.map((each) => each.merged),
  };
}

async function readCommits(
  context: CommandContext,
  repo: string,
  since: string,
  hint: string,
): Promise<MainCommit[] | string> {
  const got = await ghPagesUpTo(
    context.deps.runner,
    "api commits",
    `repos/${repo}/commits?sha=main&since=${since}T00:00:00Z`,
    since,
  );
  if (typeof got === "string") {
    return got;
  }
  if (got.warning !== undefined) {
    return `gh api commits printed ${got.entries.length} commits since ${since}, the most one listing reads, so some would be missing. ${hint}`;
  }
  return got.entries.map((raw) => ({
    sha: text(raw["sha"]),
    at: text(obj(obj(raw["commit"])["committer"])["date"]),
    message: text(obj(raw["commit"])["message"]),
  }));
}

export async function readWindow(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  since: string,
  hint: string,
): Promise<
  | {
      defaults: DigestDefault[];
      pulls: DigestPull[];
      merged: MergedPull[];
      commits: MainCommit[];
    }
  | string
> {
  const defaults = await readDefaults(context, ledger, repo, since);
  if (typeof defaults === "string") {
    return defaults;
  }
  const pulls = await readPulls(context, repo, since, hint);
  if (typeof pulls === "string") {
    return pulls;
  }
  const commits = await readCommits(context, repo, since, hint);
  if (typeof commits === "string") {
    return commits;
  }
  return { defaults, ...pulls, commits };
}

export type WindowRead = Exclude<
  Awaited<ReturnType<typeof readWindow>>,
  string
>;

export async function digestOfWindow(
  context: CommandContext,
  {
    since,
    owner,
    repo,
    read,
  }: { since: string; owner: string; repo: string; read: WindowRead },
): Promise<TwoWayDigest | string> {
  const reverted = new Set(
    revertedChanges(read.merged, read.commits).map((change) => change.number),
  );
  const items = await twoWayDigestItems({
    since,
    owner,
    defaults: read.defaults,
    pulls: read.pulls,
    reverted,
    runner: context.deps.runner,
    repo,
  });
  if (typeof items === "string") {
    return items;
  }
  const falls = await readFalls(context);
  if (typeof falls === "string") {
    return falls;
  }
  return renderTwoWayDigest({
    since,
    items,
    falls: twoWayDigestFalls({ since, falls }),
  });
}

export async function readDigestSource(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  since: string,
  hint: string,
): Promise<DigestSource | string> {
  const read = await readWindow(context, ledger, repo, since, hint);
  if (typeof read === "string") {
    return read;
  }
  const falls = await readFalls(context);
  if (typeof falls === "string") {
    return falls;
  }
  return {
    defaults: read.defaults,
    pulls: read.pulls,
    reverted: new Set(
      revertedChanges(read.merged, read.commits).map((change) => change.number),
    ),
    falls,
  };
}
