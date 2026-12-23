import {
  patternCheckOf,
  type ComparedRefs,
  type PatternCheck,
} from "../judge/index.js";
import type { CommandContext } from "../runtime/index.js";
import { upstreamGateMode } from "./judge-modes.js";

const FEATURE_FLAGGED = "feature-flagged";

export async function checkPattern(
  context: CommandContext,
  root: string,
  repo: string,
  pattern: string,
  refs: ComparedRefs = {},
): Promise<PatternCheck> {
  const { runner, env } = context.deps;
  return patternCheckOf({
    runner,
    env,
    root,
    repo,
    pattern,
    ...refs,
    upstreamGate:
      pattern === FEATURE_FLAGGED ? await upstreamGateMode(context) : "audit",
  });
}

export function refusalOf(check: PatternCheck): string | undefined {
  return check.status === "fails"
    ? `pattern mismatch: ${check.reason}. Fix the diff, or declare the safety pattern that fits it, then rerun \`harness pr open\`.`
    : undefined;
}

export function reportOf(check: PatternCheck, pattern: string): string {
  if (check.status === "passes") {
    return `pattern check: the diff passes ${pattern}\n`;
  }
  if (check.status === "fails") {
    return `pattern check: pattern mismatch: ${check.reason}\n`;
  }
  return `pattern check: not run for ${pattern}; the judge's precheck decides it\n`;
}
