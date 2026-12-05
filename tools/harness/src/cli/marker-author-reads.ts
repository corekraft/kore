import { markerAuthorsOn } from "../decision/index.js";
import { ghJson } from "../ledger/index.js";
import { markerTrustOf } from "./poll-helpers.js";
import {
  authorOf,
  authorShapeError,
  trustedComments,
  type AuthorTrust,
  type MarkerAuthor,
} from "../marker-author/index.js";
import type { CommandContext } from "../runtime/index.js";

export type { AuthorTrust } from "../marker-author/index.js";

type Result<T> = { readonly value: T } | { readonly error: string };

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;
const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

export interface MarkerComment {
  readonly id: number;
  readonly body: string;
  readonly createdAt: string;
  readonly url: string;
  readonly login: string;
  readonly author: MarkerAuthor | null;
}

function pagesRows(pages: unknown[]): unknown[] {
  return pages.flatMap((page) => (Array.isArray(page) ? page : [page]));
}

export async function issueCommentsRead(
  context: CommandContext,
  repo: string,
  issue: number,
): Promise<Result<MarkerComment[]>> {
  const pages = await ghJson(context.deps.runner, "api issues comments", [
    "api",
    `repos/${repo}/issues/${issue}/comments`,
    "--paginate",
    "--slurp",
  ]);
  if (typeof pages === "string") {
    return { error: pages };
  }
  const rows = pagesRows(Array.isArray(pages) ? pages : []);
  const shape = authorShapeError(rows);
  if (shape !== undefined) {
    return {
      error: `gh api read the comments on #${issue}, but ${shape}, so no comment's author can be checked. Check gh auth status, then rerun.`,
    };
  }
  return {
    value: rows.map((row) => {
      const found = isObj(row) ? row : {};
      const author = authorOf(found["user"]);
      return {
        id: typeof found["id"] === "number" ? found["id"] : 0,
        body: text(found["body"]),
        createdAt: text(found["created_at"]),
        url: text(found["html_url"]),
        login: author?.login ?? "",
        author,
      };
    }),
  };
}

export async function authoredCommentsOf(
  context: CommandContext,
  repo: string,
  issue: number,
): Promise<Result<readonly MarkerComment[] | undefined>> {
  const { fs } = context.deps;
  const root = await context.deps.root();
  const trust = await markerTrustOf(
    context,
    (await markerAuthorsOn(fs, root)) === true,
  );
  if ("error" in trust) {
    return trust;
  }
  if (trust.value === undefined) {
    return { value: undefined };
  }
  return trustedIssueComments(context, repo, issue, trust.value);
}

export async function trustedIssueComments(
  context: CommandContext,
  repo: string,
  issue: number,
  trust: AuthorTrust,
): Promise<Result<readonly MarkerComment[]>> {
  const read = await issueCommentsRead(context, repo, issue);
  return "error" in read ? read : { value: trustedComments(read.value, trust) };
}
