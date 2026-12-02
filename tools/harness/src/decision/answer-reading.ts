import { classifyDecisionReply, type DecisionReply } from "../ledger/index.js";
import { readSender } from "../sender/index.js";
import { READING_COMMAND } from "./post.js";
import type { DecisionBrief } from "./brief.js";
import { researcherBriefOf, researcherNameOf } from "./answer-researcher.js";

export { optionNameOf, optionNamed } from "./option-name.js";

export interface TimedComment {
  readonly body: string;
  readonly at: string;
}

export interface ReadingAt {
  readonly body: string;
  readonly at: number;
}

export interface LatestReply {
  readonly reply: DecisionReply;
  readonly at: number;
}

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

const READ_AS_OPTION = /\bread as option ([^\s,.;:!?]+)/i;

export function namedOptionOf(body: string): string | undefined {
  return READ_AS_OPTION.exec(body)?.[1];
}

export function labelOf(option: string): string {
  const colon = option.indexOf(":");
  return (colon === -1 ? option : option.slice(0, colon)).trim();
}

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

export interface AnswerSpawn {
  readonly outcome: "spawn";
  readonly issue: number;
  readonly name: string;
  readonly brief: string;
  readonly reason: string;
  readonly resume?: true;
}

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
