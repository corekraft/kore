import type { Kind } from "../ledger/index.js";

export const STAGES = [
  "refine",
  "await approval",
  "orchestrate",
  "write",
  "review",
  "judge",
  "merge",
  "verify",
  "outcome",
] as const;
export type Stage = (typeof STAGES)[number];

export const ROLE_STAGES: Readonly<
  Record<string, { stage: Stage; after?: "pr.merged" }>
> = {
  writer: { stage: "write" },
  reviewer: { stage: "review" },
  judge: { stage: "judge" },
  verifier: { stage: "verify", after: "pr.merged" },
};

export const MAIN_SESSION_STAGE: Stage = "orchestrate";

export const APPROVAL_LABEL = "ready-for-agent";

export const GITHUB_STAGES: Readonly<Partial<Record<Kind, Stage>>> = {
  "issue.opened": "await approval",
  "issue.closed": "outcome",
  outcome: "outcome",
  "pr.opened": "merge",
  "pr.merged": "merge",
  "review.run": "review",
  "idea.filed": "refine",
  "decision.made": "orchestrate",
};

export const MIN_COMPLETED_IDEAS = 3;
