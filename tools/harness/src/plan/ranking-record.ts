// `plan ranking-record`: reads the owner's reply to the ranking item (plan ranking-ask, #2224) and turns it into the
// ranking file, which parses through the schema check before anything is written. The reply is the owner's
// newest untagged comment after the item and before the next tagged comment, so a reply to another item is never
// read as this one. `approve` keeps the pre-filled values; value lines set the entries they name. Silence, a
// tagged or agent reply, and a refused reply all leave the file alone.
// Docs: infra/plans/18-product-lanes.md (Step 6), ADR 0191.

import {
  OWNER_ITEMS_ISSUE,
  classifyDecisionReply,
  isTaggedComment,
} from "../ledger/index.js";
import { RANKING_ITEM_MARKER } from "./ranking-ask.js";
import {
  RANKING_PATH,
  RANKING_VALUES,
  TIME_CRITICALITIES,
  parseRanking,
  type Rank,
  type Ranking,
} from "./ranking.js";

/** A comment on the owner-items issue: its id (GitHub numbers them in order), its author's login and its body. */
export interface RecordedComment {
  readonly id: number;
  readonly login: string;
  readonly body: string;
}

/** The sender command this record signs its refusal comments with, as every harness post names its command. */
export const RANKING_RECORD_COMMAND = "plan ranking-record";

/** The start of the hidden marker a refusal comment carries; the reply's comment id follows it. */
const REFUSAL_PREFIX = "<!-- ranking-record:refusal:";

/** The marker of the refusal comment for one owner reply, keyed on that reply's comment id. */
export function refusalMarkerOf(replyId: number): string {
  return `${REFUSAL_PREFIX}${replyId} -->`;
}

/** Whether a comment is a refusal this command posted, so the reply window can pass over it. */
export function isRefusalComment(body: string): boolean {
  return body.includes(REFUSAL_PREFIX);
}

/**
 * The refusal comment for an invalid owner reply: its marker, what is wrong with the reply, and the reply quoted
 * line by line, so the owner sees what was read. The sender line is added when the comment is posted.
 */
export function refusalBodyOf(
  reply: RecordedComment,
  problems: string,
): string {
  const quoted = reply.body.split(/\r?\n/).map((line) => `> ${line}`.trimEnd());
  return [
    refusalMarkerOf(reply.id),
    "Your reply to the ranking item was not applied, so nothing was written.",
    "",
    problems,
    "",
    "Your reply, as it was read:",
    "",
    ...quoted,
    "",
    "Reply again with approve, or with value lines as the ranking item lists them. The newest reply is the one read.",
  ].join("\n");
}

/** A reply that sets no ranking, or an item that cannot be read; the message names each problem and its fix, and nothing is written when one is thrown. */
export class RankingRecordError extends Error {}

/** One value line of a reply: the entry it names and the rank it sets. */
interface Change {
  readonly name: string;
  readonly rank: Rank;
}

/** `- <name>: value <N>, normal|urgent`, the same line the ranking item lists each entry on; the dash is optional. */
const VALUE_LINE =
  /^(?:-\s*)?(.+?):\s*value\s+(\S+?)\s*,\s*(normal|urgent)\.?$/i;
const REPLY_FIX =
  "write each entry you change as a line `- <name>: value <N>, normal|urgent`, or reply approve to accept the values as listed";

/** The one ranking item among the comments, or undefined when the ask has not posted one. Refused when there are more. */
export function findRankingItem(
  comments: readonly RecordedComment[],
): RecordedComment | undefined {
  const items = comments.filter(
    (comment) =>
      isTaggedComment(comment.body) &&
      comment.body.includes(RANKING_ITEM_MARKER),
  );
  if (items.length > 1) {
    throw new RankingRecordError(
      `${items.length} comments on the owner-items issue carry the ranking item, so a reply cannot be tied to one of them. Delete all but the one the owner replies to, then rerun.`,
    );
  }
  return items[0];
}

/**
 * The owner's reply to the item: the newest untagged, non-empty comment by the owner after it, before the next
 * tagged comment. Silence, or a tagged comment first, yields undefined. Comments from other logins are skipped.
 */
export function ownerReplyTo(
  item: RecordedComment,
  comments: readonly RecordedComment[],
  owner: string,
): RecordedComment | undefined {
  let reply: RecordedComment | undefined;
  const after = comments
    .filter((comment) => comment.id > item.id)
    .sort((a, b) => a.id - b.id);
  for (const comment of after) {
    if (isTaggedComment(comment.body)) {
      // This command's own refusals pass over the window; any other tagged comment ends it.
      if (!isRefusalComment(comment.body)) {
        break;
      }
      continue;
    }
    if (comment.login === owner && comment.body.trim() !== "") {
      reply = comment;
    }
  }
  return reply;
}

/** Whether a name is an entry on the ranking item, a product or a capability. */
function isOnItem(base: Ranking, name: string): boolean {
  return base.products.has(name) || base.capabilities.has(name);
}

/** The value lines of a free-text reply, each one checked; every problem is named at once. */
function changesOf(body: string, base: Ranking): Change[] {
  const problems: string[] = [];
  const changes: Change[] = [];
  const named = new Set<string>();
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "") {
      continue;
    }
    const match = VALUE_LINE.exec(line);
    if (match === null) {
      problems.push(`"${line}" is not a value line; ${REPLY_FIX}`);
      continue;
    }
    const [, name = "", valueText = "", timeText = ""] = match;
    const value = RANKING_VALUES.find((each) => String(each) === valueText);
    const timeCriticality = TIME_CRITICALITIES.find(
      (each) => each === timeText.toLowerCase(),
    );
    if (!isOnItem(base, name)) {
      problems.push(
        `${name} is not on the ranking item; a new entry goes in the ranking file, then the ask is rerun`,
      );
    } else if (named.has(name)) {
      problems.push(`${name} is set twice; keep one line for it`);
    } else if (value === undefined) {
      problems.push(
        `${name} has value ${valueText}; use one of ${RANKING_VALUES.join(", ")}`,
      );
    }
    named.add(name);
    if (value !== undefined && timeCriticality !== undefined) {
      changes.push({ name, rank: { value, timeCriticality } });
    }
  }
  if (problems.length > 0) {
    throw new RankingRecordError(
      `the reply sets no ranking; nothing was written:\n${problems.map((p) => `- ${p}`).join("\n")}`,
    );
  }
  return changes;
}

/** The base ranking with each change applied to the products and the capabilities that carry the name. */
function withChanges(base: Ranking, changes: readonly Change[]): Ranking {
  const products = new Map(base.products);
  const capabilities = new Map(base.capabilities);
  for (const { name, rank } of changes) {
    if (products.has(name)) {
      products.set(name, rank);
    }
    if (capabilities.has(name)) {
      capabilities.set(name, rank);
    }
  }
  return { products, capabilities };
}

/**
 * The ranking the owner's reply sets, over the pre-filled base. `approve` keeps the base as it is; value lines
 * change the entries they name. Any other reply, such as a question, reject, hold, an option or "approve all",
 * sets nothing and is refused with the fix named.
 */
export function applyReply(body: string, base: Ranking): Ranking {
  const reply = classifyDecisionReply(body, OWNER_ITEMS_ISSUE, "");
  if (reply === undefined) {
    throw new RankingRecordError(
      `the reply is empty or written by a session, not the owner, so it sets no ranking; nothing was written. ${REPLY_FIX}`,
    );
  }
  if (reply.kind === "approve") {
    return base;
  }
  if (reply.kind !== "free-text") {
    const word = reply.kind === "approve-all" ? "approve all" : reply.kind;
    throw new RankingRecordError(
      `the reply reads as ${word}, which sets no ranking; nothing was written. ${REPLY_FIX}`,
    );
  }
  return withChanges(base, changesOf(body, base));
}

function entriesOf(ranks: ReadonlyMap<string, Rank>) {
  return Object.fromEntries(
    [...ranks].map(([name, rank]) => [
      name,
      { value: rank.value, timeCriticality: rank.timeCriticality },
    ]),
  );
}

/**
 * The text the ranking file is written as: JSON-compatible YAML, checked through the schema before it is returned,
 * so an invalid ranking is never written. The schema check's refusal propagates unchanged.
 */
export function rankingText(ranking: Ranking): string {
  const text = `${JSON.stringify({ products: entriesOf(ranking.products), capabilities: entriesOf(ranking.capabilities) }, null, 2)}\n`;
  parseRanking(text, RANKING_PATH);
  return text;
}
