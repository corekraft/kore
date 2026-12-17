import { JudgeError } from "../judge/index.js";
import { ROLE_VARIABLE } from "../sender/index.js";
import type { CliDeps } from "../runtime/index.js";
import { roleToken, roleTokensOn } from "../session/index.js";

export const REVIEWER_IDENTITY = "app/kore-reviewer";

const REVIEWER_ROLE = "principles-review";

export async function sessionReviewers(
  deps: CliDeps,
): Promise<readonly string[] | undefined> {
  return deps.env[ROLE_VARIABLE] === REVIEWER_ROLE && (await roleTokensOn(deps))
    ? [REVIEWER_IDENTITY]
    : undefined;
}

export interface ReviewerIdentity {
  readonly reviewers?: readonly string[] | undefined;
  readonly env?: Record<string, string> | undefined;
}

const ambientEnv = (
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );

export async function reviewerIdentity(
  deps: CliDeps,
): Promise<ReviewerIdentity> {
  const token = await roleToken(deps, REVIEWER_ROLE);
  if (token === undefined) {
    return {};
  }
  if ("error" in token) {
    throw new JudgeError(token.error);
  }
  return {
    reviewers: [REVIEWER_IDENTITY],
    env: { ...ambientEnv(deps.env), GH_TOKEN: token.token },
  };
}
