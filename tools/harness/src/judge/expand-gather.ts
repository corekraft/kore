import { readExpandStep } from "./expand-step.js";
import type { ExpandCheck } from "./expand-step-check.js";
import type { Api } from "./manifest-source.js";
import type { JudgeTrust } from "./trusted-comments.js";

export function gatherExpandStep(args: {
  api: Api;
  rest: Api;
  pr: number;
  repo: string;
  view: { headCommittedAt: string | undefined };
  reviewers: readonly string[];
  trust: JudgeTrust;
  declared: { idea: string | undefined; expandStep: number };
}): Promise<ExpandCheck> {
  const { api, rest, pr, repo, view, reviewers, trust, declared } = args;
  return readExpandStep(
    api,
    {
      pr,
      repo,
      expandPr: declared.expandStep,
      idea: declared.idea,
      headCommittedAt: view.headCommittedAt,
      reviewers,
      trust,
    },
    rest,
  );
}
