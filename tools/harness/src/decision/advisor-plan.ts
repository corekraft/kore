import { modelFamilyOf } from "../runtime/index.js";

export const CHALLENGER_MODELS = [
  "claude-sonnet-5-6",
  "claude-haiku-5-5",
  "claude-opus-5-5",
] as const;
const CHALLENGERS_NEEDED = 2;

export interface AdvisorCase {
  readonly needsChallengers: boolean;
  readonly authorModel: string | undefined;
  readonly verdictModels: readonly string[];
  readonly spent: boolean;
}

export type AdvisorStep =
  | { readonly kind: "advisor" }
  | { readonly kind: "challenger"; readonly model: string }
  | { readonly kind: "hand-over"; readonly reason: string };

export function advisorStep(given: AdvisorCase): AdvisorStep {
  const { authorModel, verdictModels } = given;
  if (
    !given.needsChallengers ||
    given.spent ||
    new Set(verdictModels.map(modelFamilyOf)).size >= CHALLENGERS_NEEDED
  ) {
    return { kind: "advisor" };
  }
  if (authorModel === undefined) {
    return {
      kind: "hand-over",
      reason:
        "the brief does not name the model that wrote it, so no challenger can post a verdict on it",
    };
  }
  const verdictFamilies = verdictModels.map(modelFamilyOf);
  const model = CHALLENGER_MODELS.find(
    (candidate) =>
      modelFamilyOf(candidate) !== modelFamilyOf(authorModel) &&
      !verdictFamilies.includes(modelFamilyOf(candidate)),
  );
  return model === undefined
    ? { kind: "hand-over", reason: "no other challenger model is left" }
    : { kind: "challenger", model };
}
