// The draft graph `plan graph-check --from` reads: a JSON document of nodes, each an issue as the
// graph reader returns it, with its blockedBy list as its edges. Pure: it reads text, not files.
import type { IssueInput } from "../plan/index.js";
import { CommandError } from "../runtime/index.js";

const SHAPE_HINT =
  'Write the draft as {"nodes": [{"number": 1, "state": "open", "labels": [], "body": "", "blockedBy": []}]}, then rerun.';

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isWholeNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isNumberList = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every(isWholeNumber);

/** The issues a draft graph names, each with the numbers it is blocked by; a malformed draft is named with its fix. */
export function draftIssues(text: string): IssueInput[] {
  let document: unknown;
  try {
    document = JSON.parse(text) as unknown;
  } catch (error) {
    throw new CommandError(
      `The draft graph is not JSON (${error instanceof Error ? error.message : "unreadable"}). ${SHAPE_HINT}`,
    );
  }
  if (!isObject(document) || !Array.isArray(document["nodes"])) {
    throw new CommandError(
      `The draft graph needs a top-level "nodes" array. ${SHAPE_HINT}`,
    );
  }
  return document["nodes"].map((node: unknown, index) => issueOf(node, index));
}

function issueOf(node: unknown, index: number): IssueInput {
  const position = index + 1;
  if (!isObject(node) || !isWholeNumber(node["number"])) {
    throw new CommandError(
      `Draft node ${position} needs a positive whole-number "number". Give each node the issue number it stands for.`,
    );
  }
  const number = node["number"];
  const state = node["state"];
  if (state !== "open" && state !== "closed") {
    throw new CommandError(
      `Draft #${number} needs "state": "open" or "closed".`,
    );
  }
  const labels = node["labels"] ?? [];
  if (!isTextList(labels)) {
    throw new CommandError(
      `Draft #${number} needs "labels" to be a list of strings.`,
    );
  }
  const body = node["body"] ?? "";
  if (typeof body !== "string") {
    throw new CommandError(`Draft #${number} needs "body" to be text.`);
  }
  const blockedBy = node["blockedBy"] ?? [];
  if (!isNumberList(blockedBy)) {
    throw new CommandError(
      `Draft #${number} needs "blockedBy" to be a list of whole issue numbers.`,
    );
  }
  return { number, state, labels, body, blockedBy };
}
