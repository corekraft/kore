// Role bounds for the delivery loop's read-only agents (ADR 0078). Panes run in
// bypass mode, so these guard rules, not permission prompts, keep the
// reader from writing files. The delivery roles are bounded in guard-role-delivery.ts, and a
// read-only role's shell in guard-role-shell.ts. The host names the role as `agent_type` when a
// session starts with `claude --agent <role>`; a session without one is not bounded here.
//
// These rules enforce from the start, not in audit mode: the owner approved
// enforcing the plan 11 role guards on 2026-11-12, which ADR 0080 requires a
// person to do. A new capability for a role needs a guard case first.
import { checkDelivery } from "./guard-role-delivery.js";
import {
  DELIVERY_ROLES,
  FLAGGED_ROLES,
  READ_ONLY_ROLES,
  REPORTING_ROLES,
} from "./guard-roles.js";
import { checkProtected } from "./guard-role-protected.js";
import { checkReadOnlyBash } from "./guard-role-shell.js";
import { readOnly, replNotRead, WRITE_TOOLS } from "./guard-role-writes.js";
import { type Finding } from "./guard-verdict.js";

const READ_ONLY_ROLE_SET = new Set<string>(READ_ONLY_ROLES);
const FLAGGED_ROLE_SET = new Set<string>(FLAGGED_ROLES);

/** The role this session is bounded as, or undefined: no role, a role no group names, or a flagged role while factory-roles is off. */
function boundRole(
  agentType: unknown,
  factoryRoles: boolean,
): string | undefined {
  if (typeof agentType !== "string") {
    return undefined;
  }
  if (FLAGGED_ROLE_SET.has(agentType) && !factoryRoles) {
    return undefined;
  }
  return DELIVERY_ROLES.has(agentType) || READ_ONLY_ROLE_SET.has(agentType)
    ? agentType
    : undefined;
}

/**
 * The role bounds for one tool call; null when the session has no bounded role or the call is within it.
 * `cwd` is the directory the call runs in (the root by default); `helpExempt` is gated-help-exempt (#973);
 * `factoryRoles` is factory-roles, without which a flagged role (the live advisor) is not bounded here.
 */
export function checkRole(
  agentType: unknown,
  tool: string,
  input: Record<string, unknown>,
  root: string,
  {
    cwd = root,
    helpExempt = false,
    factoryRoles = false,
  }: { cwd?: string; helpExempt?: boolean; factoryRoles?: boolean } = {},
): Finding {
  const role = boundRole(agentType, factoryRoles);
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
  if (WRITE_TOOLS.has(tool)) {
    return readOnly(`${tool}`);
  }
  if (tool === "REPL") {
    return replNotRead();
  }
  if (tool === "Bash" && typeof input["command"] === "string") {
    return checkReadOnlyBash(role, input["command"]);
  }
  return null;
}
