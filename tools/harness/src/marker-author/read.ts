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
