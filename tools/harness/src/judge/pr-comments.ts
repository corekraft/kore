import type { PrComment } from "./checks.js";

type Row = Record<string, unknown>;

const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : "";

function parsed(stdout: string): unknown {
  try {
    const value: unknown = JSON.parse(stdout);
    return value;
  } catch {
    return undefined;
  }
}

function commentOf(row: Row): PrComment {
  const user = isRow(row["user"]) ? row["user"] : {};
  const app = isRow(row["performed_via_github_app"])
    ? row["performed_via_github_app"]
    : {};
  return {
    body: textOf(row["body"]),
    author: "user" in row ? textOf(user["login"]) : undefined,
    type: textOf(user["type"]) || undefined,
    appSlug: textOf(app["slug"]) || undefined,
    createdAt: textOf(row["created_at"]),
  };
}

export function parsePrComments(stdout: string): PrComment[] | undefined {
  const pages = parsed(stdout);
  if (!Array.isArray(pages) || !pages.every(Array.isArray)) {
    return undefined;
  }
  const rows: unknown[] = pages.flat();
  return rows.every(isRow) ? rows.map(commentOf) : undefined;
}
