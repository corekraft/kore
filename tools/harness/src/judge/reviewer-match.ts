import type { PrComment } from "./checks.js";

const APP_PREFIX = "app/";

export type Commenter = Pick<PrComment, "author" | "type" | "appSlug">;

export function isReviewer(
  comment: Commenter,
  reviewers: readonly string[],
): boolean {
  return reviewers.some((entry) => matches(comment, entry));
}

function matches(comment: Commenter, entry: string): boolean {
  if (!entry.startsWith(APP_PREFIX)) {
    return comment.author === entry;
  }
  const slug = entry.slice(APP_PREFIX.length);
  return (
    comment.type === "Bot" &&
    comment.appSlug === slug &&
    comment.author === `${slug}[bot]`
  );
}
