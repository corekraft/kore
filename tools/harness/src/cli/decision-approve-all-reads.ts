// The gh reads of `decision approve-all` (plan 18, #2260): the repository's name, the owner-items issue's body and
// comments, its body's edit history, the open decisions, and each decision's comments. Beside the command file, so
// that file stays within the line budget. Each read returns its value, or the message that says what failed and
// what to do; no read writes anything.
import type { AnswerComment, BodyEdit } from "../decision/index.js";
import { editPageOf } from "../decision/index.js";
import { ghJson, OWNER_ITEMS_ISSUE } from "../ledger/index.js";
import {
  GraphReadError,
  readGraphIssues,
  type IssueInput,
} from "../plan/index.js";
import type { CommandContext } from "../runtime/index.js";

/** A value, or the message of the read that failed and what to do about it. */
export type Result<T> = { readonly value: T } | { readonly error: string };

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";
const entries = (value: unknown): Obj[] =>
  Array.isArray(value) ? value.map((item) => (isObj(item) ? item : {})) : [];

/** The edit history query: one page of the owner-items body's edits, newest first as GitHub keeps them. */
const EDIT_QUERY = `query($owner: String!, $name: String!, $after: String) { repository(owner: $owner, name: $name) { issue(number: ${OWNER_ITEMS_ISSUE}) { userContentEdits(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { createdAt diff } } } } }`;

/** The repository's owner/name, read from gh. */
export async function readRepo(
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
  const name = text(isObj(view) ? view["nameWithOwner"] : undefined);
  return name === ""
    ? {
        error:
          "gh repo view printed no nameWithOwner for this checkout, so decision approve-all cannot name its repository. Check gh auth status and the checkout's remote, then rerun.",
      }
    : { value: name };
}

/** The owner-items issue's current body and its comments, read with gh. */
export async function readOwnerItems(
  context: CommandContext,
  repo: string,
): Promise<Result<{ body: string; comments: AnswerComment[] }>> {
  const issue = await ghJson(context.deps.runner, "issue view", [
    "issue",
    "view",
    String(OWNER_ITEMS_ISSUE),
    "--repo",
    repo,
    "--json",
    "body,comments",
  ]);
  if (typeof issue === "string") {
    return { error: issue };
  }
  if (!isObj(issue) || typeof issue["body"] !== "string") {
    return {
      error: `gh issue view printed no body for #${OWNER_ITEMS_ISSUE}, so decision approve-all cannot read its inbox: check gh auth status, then rerun.`,
    };
  }
  return {
    value: {
      body: issue["body"],
      comments: entries(issue["comments"]).map((comment) => ({
        body: text(comment["body"]),
        at: text(comment["createdAt"]),
      })),
    },
  };
}

/** The owner-items body's whole edit history, every page of it, read through gh api graphql. */
export async function readEdits(
  context: CommandContext,
  repo: string,
): Promise<Result<BodyEdit[]>> {
  const [owner, name] = repo.split("/");
  if (owner === undefined || name === undefined || name === "") {
    return {
      error: `The repository "${repo}" is not owner/name, so decision approve-all cannot read the edit history: check the checkout's remote, then rerun.`,
    };
  }
  const edits: BodyEdit[] = [];
  let after: string | undefined;
  for (;;) {
    const answer = await ghJson(context.deps.runner, "issue edit history", [
      "api",
      "graphql",
      "-f",
      `query=${EDIT_QUERY}`,
      "-f",
      `owner=${owner}`,
      "-f",
      `name=${name}`,
      ...(after === undefined ? [] : ["-f", `after=${after}`]),
    ]);
    if (typeof answer === "string") {
      return { error: answer };
    }
    const page = editPageOf(answer);
    if (typeof page === "string") {
      return { error: page };
    }
    edits.push(...page.edits);
    if (page.next === undefined) {
      return { value: edits };
    }
    if (page.next === after) {
      return {
        error: `GitHub returned the same edit history page twice for #${OWNER_ITEMS_ISSUE}, so decision approve-all stopped reading it: rerun the approve all.`,
      };
    }
    after = page.next;
  }
}

/**
 * Every open issue, in ascending order. The unblock counter needs each dependent, so the reader reads them all;
 * the decisions are the ones carrying the decision brief label.
 */
export async function readOpenGraph(
  context: CommandContext,
  repo: string,
): Promise<Result<IssueInput[]>> {
  try {
    const graph = await readGraphIssues(context.deps.runner, repo, {
      kind: "open",
    });
    return {
      value: graph
        .filter((issue) => issue.state === "open")
        .sort((a, b) => a.number - b.number),
    };
  } catch (error) {
    if (error instanceof GraphReadError) {
      return { error: error.message };
    }
    throw error;
  }
}

/** One decision's comments, as the decision answer reads them. */
export async function readComments(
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
    value: entries(isObj(issue) ? issue["comments"] : undefined).map(
      (comment) => ({
        body: text(comment["body"]),
        at: text(comment["createdAt"]),
      }),
    ),
  };
}
