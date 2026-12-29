import { JudgeError } from "./errors.js";

export interface ReviewerSources {
  flag?: string | undefined;
  configured?: readonly string[] | undefined;
  owner: string;
}

export interface ReviewAccount {
  readonly author?: string | undefined;
  readonly type?: string | undefined;
  readonly appSlug?: string | undefined;
}

const APP_REVIEWER = /^app\/(.+)$/;

function isAccount(account: ReviewAccount, reviewer: string): boolean {
  const slug = APP_REVIEWER.exec(reviewer)?.[1];
  return slug === undefined
    ? account.author === reviewer
    : account.author === `${slug}[bot]` &&
        account.type === "Bot" &&
        account.appSlug === slug;
}

export function isListedReviewer(
  account: ReviewAccount,
  reviewers: readonly string[],
): boolean {
  return reviewers.some((reviewer) => isAccount(account, reviewer));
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
