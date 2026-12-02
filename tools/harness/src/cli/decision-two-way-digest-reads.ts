// The reads the two-way digest gathers for one window (plan 18, #2261, #2262): the defaults from the ledger
// and GitHub, the merged pull requests, the commits on main, and the falls. The digest command and the decision
// inbox read them here, so both see the same facts. Read-only: it writes nothing.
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

/** The most merged pull requests one listing reads; a window with more would drop the rest, so it is refused. */
const PR_LIMIT = 1000;
const PR_FIELDS =
  "number,title,body,labels,mergedAt,mergeCommit,headRefOid,reviews,comments";

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
/** A JSON value as an object, or an empty one. */
export const obj = (value: unknown): Obj => (isObj(value) ? value : {});
/** A JSON value as text, or the empty text. */
export const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map(obj) : [];
const names = (value: unknown): string[] =>
  entries(value)
    .map((label) => text(label["name"]))
    .filter((name) => name !== "");

/** The defaults the ledger holds from the window on, each with its title and labels read from GitHub, marked when overturned. */
async function readDefaults(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  since: string,
): Promise<DigestDefault[] | string> {
  const defaulted = (
    await ledger.list({
      kind: "decision.defaulted",
      since: `${since}T00:00:00Z`,
    })
  ).events.filter(
    (event): event is LedgerEvent & { number: number } =>
      event.wouldDefault !== true && event.number !== undefined,
  );
  const overturned = (await ledger.list({ kind: "decision.overturned" }))
    .events;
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

/** One merged pull request as the digest reads it, with its merge commit for the revert check. */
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

/**
 * The pull requests merged from the window on. A listing at the limit is refused, since the rest would be missing;
 * the refusal ends with `hint`, the caller's words on what its user can do about the window.
 */
async function readPulls(
  context: CommandContext,
  repo: string,
  since: string,
  hint: string,
): Promise<{ pulls: DigestPull[]; merged: MergedPull[] } | string> {
  const listed = await ghList(context.deps.runner, "pr list", [
    "pr",
    "list",
    "--repo",
    repo,
    "--state",
    "merged",
    "--search",
    `merged:>=${since}`,
    "--limit",
    String(PR_LIMIT),
    "--json",
    PR_FIELDS,
  ]);
  if (typeof listed === "string") {
    return listed;
  }
  if (listed.length >= PR_LIMIT) {
    return `gh pr list printed ${PR_LIMIT} merged pull requests since ${since}, the most one listing reads, so some would be missing. ${hint}`;
  }
  const read = listed.map(pullOf);
  return {
    pulls: read.map((each) => each.pull),
    merged: read.map((each) => each.merged),
  };
}

/** The commits on main from the window on. A listing at the bound is refused, since the rest would be missing, with `hint` after it. */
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

/**
 * The three reads the digest needs, or the message of the first that fails. `hint` is the caller's words on what
 * its user can do about a listing at the limit; the refusal ends with it.
 */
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

/** The window's three reads, as readWindow returns them on success. */
export type WindowRead = Exclude<
  Awaited<ReturnType<typeof readWindow>>,
  string
>;

/**
 * The digest of one window: the defaults and the unasked merges, each merge carrying the link to its
 * evidence (one read-only status read per merge), the reverts marked, and the falls the ladder reports.
 * A refused read returns its message, and no digest.
 */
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

/**
 * The digest's sources for one window (the decision inbox's input): the window's reads, the merges a later
 * commit on main reverted, and the falls the ladder reports. A refused read returns its message, and the
 * reads after it are not made. `hint` is the caller's words for a listing at the limit (see readWindow).
 */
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
