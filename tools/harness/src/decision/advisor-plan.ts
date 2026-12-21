export const CHALLENGER_MODELS = [
  "claude-sonnet-5-6",
  "claude-haiku-5-5",
  "claude-opus-5-5",
] as const;
const CHALLENGERS_NEEDED = 2;

const familyOf = (model: string): string => model.replace(/-\d+-\d+$/, "");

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
    new Set(verdictModels.map(familyOf)).size >= CHALLENGERS_NEEDED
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
  const verdictFamilies = verdictModels.map(familyOf);
  const model = CHALLENGER_MODELS.find(
    (candidate) =>
      familyOf(candidate) !== familyOf(authorModel) &&
      !verdictFamilies.includes(familyOf(candidate)),
  );
  return model === undefined
    ? { kind: "hand-over", reason: "no other challenger model is left" }
    : { kind: "challenger", model };
}
