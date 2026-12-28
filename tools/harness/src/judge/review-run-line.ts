const LINE =
  /^review-run: worktree (.+) at ([0-9a-f]{40}), bundle ([0-9a-f]{40}|none)$/m;

export interface ReviewRunLine {
  branch: string;
  head: string;
  bundle: string;
}

export function reviewRunLine(
  branch: string,
  head: string,
  bundle: string | undefined,
): string {
  return `review-run: worktree ${branch} at ${head}, bundle ${bundle ?? "none"}`;
}

export function reviewRunLineOf(text: string): ReviewRunLine | undefined {
  const found = LINE.exec(text);
  return found === null
    ? undefined
    : { branch: found[1] ?? "", head: found[2] ?? "", bundle: found[3] ?? "" };
}

export function withoutReviewRunLine(text: string): string {
  return text.replace(/^review-run: .*\n?/gm, "").trim();
}
