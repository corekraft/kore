import type { MarkerAuthor } from "./trust.js";

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj =>
  typeof value === "object" && value !== null;

export function authorOf(user: unknown): MarkerAuthor | null {
  if (!isObj(user)) {
    return null;
  }
  return {
    login: typeof user["login"] === "string" ? user["login"] : "",
    type: typeof user["type"] === "string" ? user["type"] : "",
  };
}

export function authorShapeError(
  rows: readonly unknown[],
  noun: string,
): string | undefined {
  if (rows.length === 0) {
    return undefined;
  }
  const carried = rows.filter((row) => isObj(row) && "user" in row);
  if (carried.length === 0) {
    return `the ${noun} carry no author field`;
  }
  const users = carried
    .map((row) => (row as Obj)["user"])
    .filter((user): user is Obj => isObj(user));
  if (
    users.length > 0 &&
    users.every((user) => typeof user["type"] !== "string")
  ) {
    return `the ${noun} carry no type field`;
  }
  return undefined;
}

export function issueAuthorsOf(
  text: string,
  repo: string,
):
  | { readonly value: ReadonlyMap<number, MarkerAuthor | null> }
  | { readonly error: string } {
  let pages: unknown;
  try {
    pages = JSON.parse(text);
  } catch {
    return {
      error: `gh api printed output for the issues in ${repo} that is not JSON, so no issue's author can be checked. Check gh auth status, then rerun.`,
    };
  }
  if (!Array.isArray(pages)) {
    return {
      error: `gh api printed no list of pages for the issues in ${repo}, so no issue's author can be checked. Check gh auth status, then rerun.`,
    };
  }
  const rows = pages.flatMap((page) => (Array.isArray(page) ? page : [page]));
  const shape = authorShapeError(rows, "issues");
  if (shape !== undefined) {
    return {
      error: `gh api read the issues in ${repo}, but ${shape}, so no issue's author can be checked. Check gh auth status, then rerun.`,
    };
  }
  const authors = new Map<number, MarkerAuthor | null>();
  for (const row of rows) {
    const fields = isObj(row) ? row : {};
    if (typeof fields["number"] === "number") {
      authors.set(fields["number"], authorOf(fields["user"]));
    }
  }
  return { value: authors };
}
