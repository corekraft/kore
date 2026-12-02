import { readSender } from "../sender/index.js";

export const OWNER_ITEMS_ISSUE = 1923;

export type DecisionReply =
  | { kind: "approve" }
  | { kind: "reject" }
  | { kind: "hold" }
  | { kind: "option"; option: string }
  | { kind: "approve-all"; at: string }
  | { kind: "question" }
  | { kind: "free-text" };

const HC_TAG = /^<hc from="[^"]*">/;
const KEYWORD = /^(approve|reject|hold)[.!]?$/i;
const OPTION = /^option\s+([^\s.!]+)[.!]?$/i;
const APPROVE_ALL = /^approve\s+all[.!]?$/i;

export function isTaggedComment(body: string): boolean {
  return readSender(body) !== undefined || HC_TAG.test(body.trimStart());
}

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
