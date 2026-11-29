import { readSender } from "../sender/index.js";

/** The owner-items issue, where `approve all` applies to the decisions listed on it. */
export const OWNER_ITEMS_ISSUE = 1923;

/**
 * What an untagged reply on a decision issue says: a keyword, an option letter, `approve all`
 * on the owner-items issue, a question, or free text that the researcher reads back. `at` is
 * the comment's own time, carried only by `approve all`, which the decision inbox applies to
 * the decisions it listed.
 */
export type DecisionReply =
  | { kind: "approve" }
  | { kind: "reject" }
  | { kind: "hold" }
  | { kind: "option"; option: string }
  | { kind: "approve-all"; at: string }
  | { kind: "question" }
  | { kind: "free-text" };

/** An hc tag, which hc adds to a message between sessions and which a comment may carry too. */
const HC_TAG = /^<hc from="[^"]*">/;
const KEYWORD = /^(approve|reject|hold)[.!]?$/i;
const OPTION = /^option\s+([^\s.!]+)[.!]?$/i;
const APPROVE_ALL = /^approve\s+all[.!]?$/i;

/** Whether a comment body was written by a session, by its sender line or its hc tag, rather than typed by the owner. */
export function isTaggedComment(body: string): boolean {
  return readSender(body) !== undefined || HC_TAG.test(body.trimStart());
}

/**
 * Classifies one comment body the owner wrote, untagged, on a decision issue. A tagged comment
 * (a sender line or an hc tag) and an empty one, such as a reaction, are not an answer, so they
 * yield nothing. The whole reply must be the keyword, so `approve, but check the flag` is free
 * text the researcher reads back, never a silent approval. The caller decides whether the issue
 * is a decision; this reads only the text and the issue number.
 */
export function classifyDecisionReply(
  body: string,
  issue: number,
  at: string,
): DecisionReply | undefined {
  if (isTaggedComment(body)) {
    return undefined;
  }
  const text = body.trim();
  if (text === "") {
    return undefined;
  }
  if (text.endsWith("?")) {
    return { kind: "question" };
  }
  if (issue === OWNER_ITEMS_ISSUE && APPROVE_ALL.test(text)) {
    return { kind: "approve-all", at };
  }
  const keyword = KEYWORD.exec(text)?.[1]?.toLowerCase();
  if (keyword === "approve") {
    return { kind: "approve" };
  }
  if (keyword === "reject") {
    return { kind: "reject" };
  }
  if (keyword === "hold") {
    return { kind: "hold" };
  }
  const option = OPTION.exec(text)?.[1];
  if (option !== undefined) {
    return { kind: "option", option };
  }
  return { kind: "free-text" };
}
