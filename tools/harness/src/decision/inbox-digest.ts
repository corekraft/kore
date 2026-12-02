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

export const OWNER_ISSUE = OWNER_ITEMS_ISSUE;
export const DIGEST_DAYS = 7;

const DAY_MS = 86_400_000;

export interface IssueComment {
  readonly login: string;
  readonly body: string;
  readonly at: string;
}

export interface DigestSource {
  readonly defaults: readonly DigestDefault[];
  readonly pulls: readonly DigestPull[];
  readonly reverted: ReadonlySet<number>;
  readonly falls: readonly DigestFallInput[];
}

export interface DigestInput {
  readonly repo: string;
  readonly owner: string;
  readonly readDigest: (since: string) => Promise<DigestSource | string>;
}

const dayOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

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
