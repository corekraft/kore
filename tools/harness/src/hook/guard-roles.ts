export const READ_ONLY_ROLES = [
  "reader",
  "principles-review",
  "judgment",
  "researcher",
  "challenger",
  "advisor",
  "answerer",
  "orchestrator",
  "griller",
  "ticket-review",
  "evidence-freshness",
  "release-gate",
  "goal-check",
];

export const REPORTING_ROLES = ["judge"];

export const PAGE_ROLES = ["decision-page"];

export const GUARD_ROLES = [
  ...READ_ONLY_ROLES,
  ...REPORTING_ROLES,
  ...PAGE_ROLES,
  "writer",
];

export const DELIVERY_ROLES = new Set<string>([...REPORTING_ROLES, "writer"]);
