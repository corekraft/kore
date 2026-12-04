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

export type Result<T> = { readonly value: T } | { readonly error: string };

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map(obj) : [];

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

export interface AnswerFlags {
  readonly twoWayOn: boolean;
  readonly readingOn: boolean;
  readonly charterOn?: boolean;
}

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
    flags.charterOn,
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
