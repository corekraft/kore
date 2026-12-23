import {
  patternCheckOf,
  stagedReleaseOn,
  type PatternCheck,
} from "../judge/index.js";
import { bundleMainRoot, type CommandContext } from "../runtime/index.js";
import { upstreamGateMode } from "./judge-modes.js";

const FEATURE_FLAGGED = "feature-flagged";
const STAGED_RELEASE = "staged-release";
const STAGED_RELEASE_OFF =
  "the staged-release pattern is off: the judge-staged-release flag is off in the local overlay. Declare a pattern that fits the diff. The flag turns on only through a harness flag activation by the owner, never by a hand edit of the overlay.";

export async function checkPattern(
  context: CommandContext,
  root: string,
  repo: string,
  pattern: string,
  body: string,
): Promise<PatternCheck> {
  const { runner, env, fs } = context.deps;
  if (
    pattern === STAGED_RELEASE &&
    !(await stagedReleaseOn(fs, await bundleMainRoot(context.deps)))
  ) {
    return { status: "fails", reason: STAGED_RELEASE_OFF };
  }
  return patternCheckOf({
    runner,
    env,
    root,
    repo,
    pattern,
    body,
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
