// The digest part of the decision inbox (plan 18, #2262; ADR 0191): the window the digest covers and the folded
// two-way digest of that window. The window starts at the owner's last untagged comment on the owner-items issue
// (#1923) and reaches at least seven days back. The digest's sources come from the caller, and the digest's own
// gatherer and renderer build the block; this module reads and writes nothing itself.
import { isTaggedComment, OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import type { Runner } from "../runtime/index.js";
import {
  renderTwoWayDigest,
  type TwoWayDigest,
} from "./two-way-digest-render.js";
import {
  twoWayDigestFalls,
  twoWayDigestItems,
  type DigestDefault,
  type DigestFallInput,
  type DigestPull,
} from "./two-way-digest.js";

export type { TwoWayDigest } from "./two-way-digest-render.js";

/** The owner-items issue (#1923): the digest block is written into it, and the window reads the owner's comments on it. */
export const OWNER_ISSUE = OWNER_ITEMS_ISSUE;
/** How many days back the digest window reaches at least. */
export const DIGEST_DAYS = 7;

const DAY_MS = 86_400_000;

/** A comment on an issue: its author's login, its body and when it was written, as an ISO time. */
export interface IssueComment {
  readonly login: string;
  readonly body: string;
  readonly at: string;
}

/** The digest's sources for one window, read by the caller; the digest filters them to the window itself. */
export interface DigestSource {
  readonly defaults: readonly DigestDefault[];
  readonly pulls: readonly DigestPull[];
  /** The numbers of the merged pull requests a later commit on main reverted. */
  readonly reverted: ReadonlySet<number>;
  readonly falls: readonly DigestFallInput[];
}

export interface DigestInput {
  /** The `owner/name` every gh call names. */
  readonly repo: string;
  /** The owner's login: the only approver the digest recognises. */
  readonly owner: string;
  /** The digest's sources from the window's first day on, or the message that says why they cannot be read. */
  readonly readDigest: (since: string) => Promise<DigestSource | string>;
}

/** The UTC day of an instant, as YYYY-MM-DD. */
const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * The digest window's first day: the earlier of the day of the owner's latest untagged comment and the day
 * seven days before `now`. An untagged comment is one with no sender line and no hc tag, by the owner's login,
 * with text in it. With none, the window starts seven days back.
 */
export function digestWindowStart(
  comments: readonly IssueComment[],
  owner: string,
  now: string,
): string {
  const me = owner.toLowerCase();
  const floor = dayOf(Date.parse(now) - DIGEST_DAYS * DAY_MS);
  let latest: number | undefined;
  for (const comment of comments) {
    if (
      comment.login.toLowerCase() !== me ||
      comment.body.trim() === "" ||
      isTaggedComment(comment.body)
    ) {
      continue;
    }
    const at = Date.parse(comment.at);
    if (Number.isNaN(at)) {
      // A comment with no readable time (no createdAt) cannot place the window, so it is skipped.
      continue;
    }
    if (latest === undefined || at > latest) {
      latest = at;
    }
  }
  if (latest === undefined) {
    return floor;
  }
  const latestDay = dayOf(latest);
  return latestDay < floor ? latestDay : floor;
}

/**
 * The folded two-way digest of the window that starts at `since`, from the digest's sources: its items, then its
 * falls, rendered as the digest block. A refused source or gatherer returns its message, and nothing is rendered.
 */
export async function windowDigest(
  runner: Runner,
  input: DigestInput,
  since: string,
): Promise<TwoWayDigest | string> {
  const source = await input.readDigest(since);
  if (typeof source === "string") {
    return source;
  }
  const items = await twoWayDigestItems({
    since,
    owner: input.owner,
    defaults: source.defaults,
    pulls: source.pulls,
    reverted: source.reverted,
    runner,
    repo: input.repo,
  });
  if (typeof items === "string") {
    return items;
  }
  return renderTwoWayDigest({
    since,
    items,
    falls: twoWayDigestFalls({ since, falls: source.falls }),
  });
}
