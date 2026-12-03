import { checkDelivery } from "./guard-role-delivery.js";
import {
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
  const protectedFinding = checkProtected(role, tool, input, root, helpExempt);
  if (protectedFinding !== null) {
    return protectedFinding;
  }
  if (DELIVERY_ROLES.has(role)) {
    return checkDelivery(role, REPORTING_ROLES.includes(role), tool, input, {
      root,
      cwd,
    });
  }
  return null;
}
