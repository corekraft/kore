import { checkDelivery } from "./guard-role-delivery.js";
import {
  AUDIT_ROLES,
  DELIVERY_ROLES,
  READ_ONLY_ROLES,
  REPORTING_ROLES,
} from "./guard-roles.js";
import { checkProtected } from "./guard-role-protected.js";
import { type Finding } from "./guard-verdict.js";

const READ_ONLY_ROLE_SET = new Set<string>(READ_ONLY_ROLES);

function boundRole(agentType: unknown): string | undefined {
  if (typeof agentType !== "string") {
    return undefined;
  }
  return DELIVERY_ROLES.has(agentType) || READ_ONLY_ROLE_SET.has(agentType)
    ? agentType
    : undefined;
}

function boundFinding(
  role: string,
  tool: string,
  input: Record<string, unknown>,
  place: { root: string; cwd: string },
  helpExempt: boolean,
): Finding {
  const protectedFinding = checkProtected(
    role,
    tool,
    input,
    place.root,
    helpExempt,
  );
  if (protectedFinding !== null) {
    return protectedFinding;
  }
  if (DELIVERY_ROLES.has(role)) {
    return checkDelivery(
      role,
      REPORTING_ROLES.includes(role),
      tool,
      input,
      place,
    );
  }
  return null;
}

function audited(role: string, finding: Finding): Finding {
  return finding !== null && finding.action === "block" && AUDIT_ROLES.has(role)
    ? { ...finding, action: "warn" }
    : finding;
}

export function checkRole(
  agentType: unknown,
  tool: string,
  input: Record<string, unknown>,
  root: string,
  {
    cwd = root,
    helpExempt = false,
  }: { cwd?: string; helpExempt?: boolean } = {},
): Finding {
  const role = boundRole(agentType);
  if (role === undefined) {
    return null;
  }
  return audited(
    role,
    boundFinding(role, tool, input, { root, cwd }, helpExempt),
  );
}
