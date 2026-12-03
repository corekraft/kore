import { JudgeError } from "./errors.js";

export interface ReviewerSources {
  flag?: string | undefined;
  configured?: readonly string[] | undefined;
  owner: string;
}

export function reviewersFor(sources: ReviewerSources): string[] {
  if (sources.flag !== undefined) {
    const named = sources.flag
      .split(",")
      .map((login) => login.trim())
      .filter((login) => login !== "");
    if (named.length === 0) {
      throw new JudgeError(
        "--reviewer names no login. Use --reviewer <login>[,<login>], or omit it to trust the configured reviewers.",
      );
    }
    return named;
  }
  return sources.configured !== undefined && sources.configured.length > 0
    ? [...sources.configured]
    : [sources.owner];
}
