// The reads behind one open decision's answer (#2256, #2259): its comments from gh, and what decideAnswer
// decides for it, with the two-way route the decision's brief and comments give. Split from
// decision-answer-commands.ts so that file stays within its line budget.
import {
  decideAnswer,
  parseBrief,
  twoWayOf,
  type AnswerAction,
  type AnswerComment,
} from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import type { IssueInput } from "../plan/index.js";
import type { CommandContext } from "../runtime/index.js";

/** A value, or the message of the gh read or write that failed. */
export type Result<T> = { readonly value: T } | { readonly error: string };

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map(obj) : [];

/** The repository's name, read from gh. */
export async function repoName(
  context: CommandContext,
): Promise<Result<string>> {
  const view = await ghJson(context.deps.runner, "repo view", [
    "repo",
    "view",
    "--json",
    "nameWithOwner",
  ]);
  if (typeof view === "string") {
    return { error: view };
  }
  return { value: text(obj(view)["nameWithOwner"]) };
}

/** The comments on one decision, as decideAnswer reads them. */
async function readComments(
  context: CommandContext,
  repo: string,
  number: number,
): Promise<Result<AnswerComment[]>> {
  const issue = await ghJson(context.deps.runner, "issue view", [
    "issue",
    "view",
    String(number),
    "--repo",
    repo,
    "--json",
    "comments",
  ]);
  if (typeof issue === "string") {
    return { error: issue };
  }
  return {
    value: entries(obj(issue)["comments"]).map((comment) => ({
      body: text(comment["body"]),
      at: text(comment["createdAt"]),
    })),
  };
}

/**
 * The two harness flags the answer reads. twoWayOn is decision-two-way-check, which gives each decision's route;
 * readingOn is decision-free-text-readback, which alone turns the reading rules and the researcher spawn on.
 */
export interface AnswerFlags {
  readonly twoWayOn: boolean;
  readonly readingOn: boolean;
}

/** What decideAnswer decides for one decision: its brief, its comments, its two-way route, and the graph it unblocks through. */
export async function decideOne(
  context: CommandContext,
  repo: string,
  graph: readonly IssueInput[],
  decision: IssueInput,
  flags: AnswerFlags,
): Promise<Result<AnswerAction>> {
  const comments = await readComments(context, repo, decision.number);
  if ("error" in comments) {
    return comments;
  }
  const parsed = parseBrief(decision.body);
  const route = twoWayOf(
    {
      issue: decision.number,
      body: decision.body,
      comments: comments.value.map((comment) => comment.body),
    },
    flags.twoWayOn,
  );
  return {
    value: decideAnswer({
      issue: decision.number,
      state: decision.state,
      brief: "brief" in parsed ? parsed.brief : undefined,
      comments: comments.value,
      twoWay: route,
      readingRules: flags.readingOn,
      graph,
      env: context.deps.env,
    }),
  };
}
