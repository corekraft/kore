import { JudgeError } from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";
import { roleToken } from "../session/index.js";

export const REVIEWER_IDENTITY = "app/kore-reviewer";

const REVIEWER_ROLE = "principles-review";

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
