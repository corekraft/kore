// The reading rules of the decision answer (#2259): the reading a session posted after the owner's latest
// free-text reply, and the option it names with "read as option <X>". Pure: answer.ts acts on what these return.
import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { readSender } from "../sender/index.js";
import { READING_COMMAND } from "./post.js";
import type { DecisionBrief } from "./brief.js";
import { researcherBriefOf, researcherNameOf } from "./answer-researcher.js";

/** How an option is named by its letter or its label, for a reply, a reading and a message (#2846). */
export { optionNameOf, optionNamed } from "./option-name.js";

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

/** Each reply class that is not approve or an option, as the message names it. */
export const REPLY_LABELS: Record<
  Exclude<DecisionReply["kind"], "approve" | "option">,
  string
> = {
  reject: "reject",
  hold: "hold",
  question: "question",
  "free-text": "free-text",
  "approve-all": "approve-all",
};

/**
 * The spawn for the owner's free-text reply at `at` (#2259, slice 3): one researcher, named for this reply, is
 * started with the brief that reads the reply back. Nothing closes on it; its reading is what the next run acts on.
 */
export interface AnswerSpawn {
  readonly outcome: "spawn";
  readonly issue: number;
  /** The session name, one per reply: the same reply names the same session. */
  readonly name: string;
  /** The brief the researcher is given, quoting the reply. */
  readonly brief: string;
  readonly reason: string;
  /** Set when the decision is paused: decision:paused is lifted before the researcher starts, since the reply is not a question. */
  readonly resume?: true;
}

/**
 * The spawn for the owner's free-text reply at `at`, which quotes that comment's body. The session is named for the
 * reply's time, so a rerun names the same one.
 */
export function spawnOf(
  input: { readonly issue: number; readonly comments: readonly TimedComment[] },
  at: number,
  brief: DecisionBrief,
): AnswerSpawn {
  const { issue } = input;
  const reply =
    input.comments.find((comment) => Date.parse(comment.at) === at)?.body ?? "";
  return {
    outcome: "spawn",
    issue,
    name: researcherNameOf(issue, at),
    brief: researcherBriefOf(issue, reply, brief),
    reason: `one researcher reads the owner's reply on #${issue} back; nothing closes until its reading is posted`,
  };
}
