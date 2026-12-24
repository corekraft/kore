import { ghJson } from "../ledger/index.js";
import {
  authorOf,
  authorShapeError,
  trustedComments,
  type AuthorTrust,
  type MarkerAuthor,
} from "../marker-author/index.js";
import type { CommandContext } from "../runtime/index.js";
export type { AuthorTrust } from "../marker-author/index.js";
export { MARKER_AUTHORS_HELP } from "../marker-author/index.js";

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
  if (!Array.isArray(pages)) {
    return {
      error: `gh api printed no list of pages for the comments on #${issue}, so no comment's author can be checked. Check gh auth status, then rerun.`,
    };
  }
  const rows = pagesRows(pages);
  const shape = authorShapeError(rows);
  if (shape !== undefined) {
    return {
      error: `gh api read the comments on #${issue}, but ${shape}, so no comment's author can be checked. Run \`gh api repos/${repo}/issues/${issue}/comments\` and check that each comment has a user with a login and a type, then rerun.`,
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

export async function trustedIssueComments(
  context: CommandContext,
  repo: string,
  issue: number,
  trust: AuthorTrust,
): Promise<Result<readonly MarkerComment[]>> {
  const read = await issueCommentsRead(context, repo, issue);
  return "error" in read ? read : { value: trustedComments(read.value, trust) };
}

export function issueNumberOf(issue: string): Result<number> {
  const found = /(\d+)\/?$/.exec(issue)?.[1];
  if (found === undefined) {
    return {
      error: `"${issue}" names no issue number, so its comments cannot be read. Set the issue to its number or its address, e.g. 123 or https://github.com/<owner>/<repo>/issues/123, then rerun.`,
    };
  }
  return { value: Number(found) };
}
