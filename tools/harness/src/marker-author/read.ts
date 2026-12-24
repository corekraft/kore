import { trustedAuthor, type AuthorTrust, type MarkerAuthor } from "./trust.js";

type Obj = Record<string, unknown>;
type Trusted<T> = { readonly rows: T[] } | { readonly error: string };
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

export function authorShapeError(rows: readonly unknown[]): string | undefined {
  if (rows.length === 0) {
    return undefined;
  }
  const carried = rows.filter((row) => isObj(row) && "user" in row);
  if (carried.length === 0) {
    return "the comments carry no author field";
  }
  const users = carried
    .map((row) => (row as Obj)["user"])
    .filter((user): user is Obj => isObj(user));
  if (
    users.length > 0 &&
    users.every((user) => typeof user["type"] !== "string")
  ) {
    return "the comments carry no type field";
  }
  return undefined;
}

export function trustedRows<T extends Obj>(
  rows: T[],
  trust: AuthorTrust | undefined,
  what: string,
): Trusted<T> {
  if (trust === undefined) {
    return { rows };
  }
  const shape = authorShapeError(rows);
  if (shape !== undefined) {
    return {
      error: `gh api read ${what}, but ${shape}, so no comment's author can be checked. Run that gh api call by hand and check that each comment has a user with login and type. If gh leaves them out, its output changed: update gh, then rerun.`,
    };
  }
  return {
    rows: rows.filter((row) =>
      trustedAuthor(authorOf(row["user"]), trust.owner),
    ),
  };
}
