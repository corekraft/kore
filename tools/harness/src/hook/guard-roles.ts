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

export const GUARD_ROLES = [
  ...READ_ONLY_ROLES,
  ...REPORTING_ROLES,
  "decision-page",
  "writer",
];

export const DELIVERY_ROLES = new Set<string>([
  ...REPORTING_ROLES,
  "decision-page",
  "writer",
]);

export const AUDIT_ROLES = new Set<string>(["decision-page"]);

const READ_ONLY_ROLE_SET = new Set<string>(READ_ONLY_ROLES);

export function boundRole(agentType: unknown): string | undefined {
  if (typeof agentType !== "string") {
    return undefined;
  }
  return DELIVERY_ROLES.has(agentType) || READ_ONLY_ROLE_SET.has(agentType)
    ? agentType
    : undefined;
}
