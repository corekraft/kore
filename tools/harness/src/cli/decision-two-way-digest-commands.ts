// `decision two-way-digest --since <date> [--json]` (plan 18, #2261): the two-way digest of one window,
// read-only. The ledger holds the defaults and their overturns; GitHub holds the merged pull requests,
// their reviews and comments, and the commits on main that revert them. It writes nothing.
import {
  renderTwoWayDigest,
  twoWayDigestFalls,
  twoWayDigestItems,
  type DigestDefault,
  type DigestPull,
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
import type { Command, CommandContext } from "../runtime/index.js";
import { readFalls } from "./decision-two-way-digest-falls.js";
import { twoWayDigestHelp } from "./decision-two-way-digest-help.js";
import { openLedger } from "./ledger-commands.js";
import { ownerLogin } from "./poll-helpers.js";

const FAILED = 1;
const USAGE = 2;
/** The most merged pull requests one listing reads; a window with more would drop the rest, so it is refused. */
const PR_LIMIT = 1000;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PR_FIELDS =
  "number,title,body,labels,mergedAt,mergeCommit,headRefOid,reviews,comments";

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map(obj) : [];
const names = (value: unknown): string[] =>
  entries(value)
    .map((label) => text(label["name"]))
    .filter((name) => name !== "");

/** Prints an expected failure as the command's message, plus a JSON object first under --json. */
function fail({ json, deps }: CommandContext, message: string, code: number) {
  deps.stderr(
    `${json ? `${JSON.stringify({ error: message })}\n` : ""}${message}\n`,
  );
  return code;
}

/** A YYYY-MM-DD that names a real day: 2026-02-30 does not. */
function isRealDay(value: string): boolean {
  if (!DAY.test(value)) {
    return false;
  }
  const at = Date.parse(`${value}T00:00:00Z`);
  return (
    Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value
  );
}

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

/** The pull requests merged from the window on. A listing at the limit is refused, since the rest would be missing. */
async function readPulls(
  context: CommandContext,
  repo: string,
  since: string,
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
    return `gh pr list printed ${PR_LIMIT} merged pull requests since ${since}, the most one listing reads, so some would be missing. Pass a later --since.`;
  }
  const read = listed.map(pullOf);
  return {
    pulls: read.map((each) => each.pull),
    merged: read.map((each) => each.merged),
  };
}

/** The commits on main from the window on. A listing at the bound is refused, since the rest would be missing. */
async function readCommits(
  context: CommandContext,
  repo: string,
  since: string,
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
    return `gh api commits printed ${got.entries.length} commits since ${since}, the most one listing reads, so some would be missing. Pass a later --since.`;
  }
  return got.entries.map((raw) => ({
    sha: text(raw["sha"]),
    at: text(obj(obj(raw["commit"])["committer"])["date"]),
    message: text(obj(raw["commit"])["message"]),
  }));
}

/** The three reads the digest needs, or the message of the first that fails. */
async function readWindow(
  context: CommandContext,
  ledger: Ledger,
  repo: string,
  since: string,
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
  const pulls = await readPulls(context, repo, since);
  if (typeof pulls === "string") {
    return pulls;
  }
  const commits = await readCommits(context, repo, since);
  if (typeof commits === "string") {
    return commits;
  }
  return { defaults, ...pulls, commits };
}

/** The window's three reads, as readWindow returns them on success. */
type WindowRead = Exclude<Awaited<ReturnType<typeof readWindow>>, string>;

/**
 * The digest of one window: the defaults and the unasked merges, each merge carrying the link to its
 * evidence (one read-only status read per merge), the reverts marked, and the falls the ladder reports.
 * A refused read returns its message, and no digest.
 */
async function windowDigest(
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

const twoWayDigest: Command = {
  summary:
    "list the two-way decisions that defaulted and the pull requests merged without the owner's approval since a day, read-only",
  options: { since: "string" },
  help: twoWayDigestHelp,
  async run(context) {
    const { deps, json, options } = context;
    const since = options["since"];
    if (typeof since !== "string" || !isRealDay(since)) {
      return fail(
        context,
        `decision two-way-digest needs --since <date>: a real day as YYYY-MM-DD, such as 2026-11-22. Rerun with one, for example \`harness decision two-way-digest --since 2026-11-22\`.`,
        USAGE,
      );
    }
    const opened = await openLedger(context);
    if ("error" in opened) {
      return fail(context, opened.error, FAILED);
    }
    const view = await ghJson(deps.runner, "repo view", [
      "repo",
      "view",
      "--json",
      "nameWithOwner",
    ]);
    if (typeof view === "string") {
      return fail(context, view, FAILED);
    }
    const repo = text(obj(view)["nameWithOwner"]);
    const owner = await ownerLogin(context, repo);
    if (typeof owner !== "string") {
      return fail(context, owner.error, FAILED);
    }
    const read = await readWindow(context, opened.ledger, repo, since);
    if (typeof read === "string") {
      return fail(context, read, FAILED);
    }
    const digest = await windowDigest(context, { since, owner, repo, read });
    if (typeof digest === "string") {
      return fail(context, digest, FAILED);
    }
    deps.stdout(
      json ? `${JSON.stringify(digest.model)}\n` : `${digest.text}\n`,
    );
    return 0;
  },
};

/** The two-way digest command, merged into the owner-facing decision group. */
export const twoWayDigestCommands: Record<string, Command> = {
  "two-way-digest": twoWayDigest,
};
