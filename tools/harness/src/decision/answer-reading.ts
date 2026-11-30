// The reading rules of the decision answer (#2259): the reading a session posted after the owner's latest
// free-text reply, and the option it names with "read as option <X>". Pure: answer.ts acts on what these return.
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { readSender } from "../sender/index.js";
import { READING_COMMAND } from "./post.js";

/** One comment on the decision's issue, as the reading rules read it: its body and its time as GitHub holds it. */
export interface TimedComment {
  readonly body: string;
  readonly at: string;
}

/** A reading a session posted on the issue, with its time in milliseconds. */
export interface ReadingAt {
  readonly body: string;
  readonly at: number;
}

/** The owner's latest reply on the issue: what it is, and its time in milliseconds. */
export interface LatestReply {
  readonly reply: DecisionReply;
  readonly at: number;
}

/** The time of the owner's latest free-text reply in milliseconds, or undefined when there is none. */
function latestFreeTextAt(
  issue: number,
  comments: readonly TimedComment[],
): number | undefined {
  let latest: number | undefined;
  for (const comment of comments) {
    if (readSender(comment.body) !== undefined) {
      continue;
    }
    if (
      classifyDecisionReply(comment.body, issue, comment.at)?.kind !==
      "free-text"
    ) {
      continue;
    }
    const at = Date.parse(comment.at);
    if (latest === undefined || at >= latest) {
      latest = at;
    }
  }
  return latest;
}

/**
 * The newest reading a session posted after the owner's latest free-text reply. When the latest reply is an
 * approve, the reading must also come before it: an approve that came first answers the question, not the reading.
 * Undefined when no reading qualifies.
 */
export function readingOf(
  issue: number,
  comments: readonly TimedComment[],
  latest: LatestReply,
): ReadingAt | undefined {
  const freeAt = latestFreeTextAt(issue, comments);
  if (freeAt === undefined) {
    return undefined;
  }
  let found: ReadingAt | undefined;
  for (const comment of comments) {
    if (readSender(comment.body)?.command !== READING_COMMAND) {
      continue;
    }
    const at = Date.parse(comment.at);
    if (at <= freeAt) {
      continue;
    }
    if (latest.reply.kind === "approve" && at >= latest.at) {
      continue;
    }
    if (found === undefined || at > found.at) {
      found = { body: comment.body, at };
    }
  }
  return found;
}

/** The option letter a reading names with its "read as option <X>" words; the letter stops at a space or punctuation. */
const READ_AS_OPTION = /\bread as option ([^\s,.;:!?]+)/i;

/** The option letter a reading names with "read as option <X>", or undefined when it names none. */
export function namedOptionOf(body: string): string | undefined {
  return READ_AS_OPTION.exec(body)?.[1];
}

/** The option letter: the text before the option's colon, or the whole option when it has none. */
export function labelOf(option: string): string {
  const colon = option.indexOf(":");
  return (colon === -1 ? option : option.slice(0, colon)).trim();
}
