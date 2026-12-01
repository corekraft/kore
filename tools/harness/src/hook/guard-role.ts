// Role bounds for the delivery loop's and the factory's roles (ADR 0078). Panes run in
// bypass mode, so these guard rules, not permission prompts, bound what a role may do.
// A read-only role's file tools, shell and REPL are no longer bounded here (#2806, G2):
// its definition disallows the file tools (#2847), and only checkProtected still applies
// to it. The delivery roles are bounded in guard-role-delivery.ts. The host names the role
// as `agent_type` when a session starts with `claude --agent <role>`; a session without
// one is not bounded here.
//
// These rules enforce from the start, not in audit mode: the owner approved
// enforcing the plan 11 role guards on 2026-11-12, which ADR 0080 requires a
// person to do. A new capability for a role needs a guard case first.
import { checkDelivery } from "./guard-role-delivery.js";
import {
  DELIVERY_ROLES,
  READ_ONLY_ROLES,
  REPORTING_ROLES,
} from "./guard-roles.js";
import { checkProtected } from "./guard-role-protected.js";
import { type Finding } from "./guard-verdict.js";

const READ_ONLY_ROLE_SET = new Set<string>(READ_ONLY_ROLES);

/** The role this session is bounded as, or undefined: no role, or a role no group names. */
function boundRole(agentType: unknown): string | undefined {
  if (typeof agentType !== "string") {
    return undefined;
  }
  return DELIVERY_ROLES.has(agentType) || READ_ONLY_ROLE_SET.has(agentType)
    ? agentType
    : undefined;
}

/**
 * The role bounds for one tool call; null when the session has no bounded role or the call is within it.
 * `cwd` is the directory the call runs in (the root by default); `helpExempt` is gated-help-exempt (#973).
 */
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
