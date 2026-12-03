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

export interface RecordedComment {
  readonly id: number;
  readonly login: string;
  readonly body: string;
}

export const RANKING_RECORD_COMMAND = "plan ranking-record";

const REFUSAL_PREFIX = "<!-- ranking-record:refusal:";

export function refusalMarkerOf(replyId: number): string {
  return `${REFUSAL_PREFIX}${replyId} -->`;
}

export function isRefusalComment(body: string): boolean {
  return body.includes(REFUSAL_PREFIX);
}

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

export class RankingRecordError extends Error {}

interface Change {
  readonly name: string;
  readonly rank: Rank;
}

const VALUE_LINE =
  /^(?:-\s*)?(.+?):\s*value\s+(\S+?)\s*,\s*(normal|urgent)\.?$/i;
const REPLY_FIX =
  "write each entry you change as a line `- <name>: value <N>, normal|urgent`, or reply approve to accept the values as listed";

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

function isOnItem(base: Ranking, name: string): boolean {
  return base.products.has(name) || base.capabilities.has(name);
}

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

export function rankingText(ranking: Ranking): string {
  const text = `${JSON.stringify({ products: entriesOf(ranking.products), capabilities: entriesOf(ranking.capabilities) }, null, 2)}\n`;
  parseRanking(text, RANKING_PATH);
  return text;
}
