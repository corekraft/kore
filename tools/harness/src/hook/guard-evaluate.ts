import { evaluateBash } from "./guard-bash.js";
import { evaluateFile } from "./guard-file.js";
import { checkRole } from "./guard-role.js";
import { boundRole } from "./guard-roles.js";
import {
  allow,
  applyMode,
  weigh,
  type Finding,
  type GuardContext,
  type Verdict,
} from "./guard-verdict.js";
import type { Call } from "./feedback.js";

export { withWriterBudget } from "./writer-budget.js";

export interface GuardCall extends Call {
  agent_type?: unknown;
  tool_input?: Record<string, unknown> & { file_path?: unknown };
}

export const asCall = (payload: unknown): GuardCall =>
  typeof payload === "object" && payload !== null ? (payload as GuardCall) : {};

async function commonVerdict(
  tool: unknown,
  input: Record<string, unknown>,
  ctx: GuardContext,
): Promise<Verdict> {
  if (tool === "Bash" && typeof input["command"] === "string") {
    return await evaluateBash(input["command"], ctx);
  }

  const filePath = input.file_path;
  if (
    (tool === "Read" || tool === "Write" || tool === "Edit") &&
    typeof filePath === "string"
  ) {
    const prefix = `${ctx.root}/`;
    const relative = filePath.startsWith(prefix)
      ? filePath.slice(prefix.length)
      : filePath;
    return await evaluateFile(tool, input, relative, ctx);
  }

  return allow;
}

const LOOKUP_RULE = "role-lookup-fallback";
const FALLBACK_ROLE = "reader";

function lookupFallback(
  finding: Finding,
  ctx: GuardContext,
  failure: string,
): Finding {
  if (finding === null) {
    return null;
  }
  return applyMode(
    {
      action: "block",
      rule: LOOKUP_RULE,
      message: `[guard:${LOOKUP_RULE}] ${failure}, so the guard applies the ${FALLBACK_ROLE} role's rules to this call, and this call breaks one: ${finding.message} Fix the failed lookup named above, then retry the call.`,
    },
    ctx,
  );
}

function roleFinding(
  call: GuardCall,
  tool: string,
  input: Record<string, unknown>,
  ctx: GuardContext,
): Finding {
  const options = { cwd: ctx.cwd, helpExempt: ctx.helpExempt === true };
  if (
    ctx.role === undefined &&
    ctx.lookupFailure !== undefined &&
    boundRole(call.agent_type) === undefined
  ) {
    return lookupFallback(
      checkRole(FALLBACK_ROLE, tool, input, ctx.root, options),
      ctx,
      ctx.lookupFailure,
    );
  }
  return checkRole(ctx.role ?? call.agent_type, tool, input, ctx.root, options);
}

export async function evaluate(
  payload: unknown,
  ctx: GuardContext,
): Promise<Verdict> {
  const call = asCall(payload);
  const tool = call.tool_name;
  const input = call.tool_input ?? {};

  const bounded =
    typeof tool === "string" ? roleFinding(call, tool, input, ctx) : null;
  if (bounded?.action === "block") {
    return bounded;
  }

  const common = await commonVerdict(tool, input, ctx);
  if (bounded === null) {
    return common;
  }
  return weigh([bounded, common.action === "allow" ? null : common]);
}
