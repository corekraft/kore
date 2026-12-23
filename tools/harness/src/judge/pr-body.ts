import {
  ACTIVATION,
  NONE,
  PATTERNS,
  reasonFault,
  STAGED_RELEASE_OFF,
} from "./declaration.js";
import { JudgeError } from "./errors.js";

const STAGED_RELEASE = "staged-release";

export interface PrBodyInput {
  body: string;
  pattern: string;
  issue?: number;
  closes?: boolean;
  idea?: string;
  expandStep?: number | "none";
  reason?: string;
  patternOverride?: string;
  noneOn?: boolean;
  activationOn?: boolean;
  stagedReleaseOn?: boolean;
}

export interface PrBody {
  body: string;
  warnings: string[];
}

const declarable = (pattern: string, input: PrBodyInput): boolean =>
  ((PATTERNS as readonly string[]).includes(pattern) &&
    (pattern !== STAGED_RELEASE || input.stagedReleaseOn === true)) ||
  (pattern === NONE && input.noneOn === true) ||
  (pattern === ACTIVATION && input.activationOn === true);

function reasonLine(pattern: string, reason: string | undefined): string[] {
  if (pattern !== NONE) {
    if (reason !== undefined) {
      throw new JudgeError(
        `--reason applies only to none, but the pattern is ${pattern}. Drop --reason or pass --pattern none.`,
      );
    }
    return [];
  }
  const why = reason?.trim() ?? "";
  if (why === "") {
    throw new JudgeError(
      "--pattern none needs --reason <one sentence> saying why no pattern fits; --reason is blank.",
    );
  }
  const fault = reasonFault(why);
  if (fault !== undefined) {
    throw new JudgeError(
      `--reason is refused: ${fault} Pass --reason <one sentence> saying why no pattern fits.`,
    );
  }
  return [`Reason: ${why}`];
}

function patternOverrideLine(override: string | undefined): string[] {
  if (override === undefined) {
    return [];
  }
  const why = override.trim();
  if (why === "") {
    throw new JudgeError(
      "--pattern-override needs a reason <one sentence> saying why the ticket's safety pattern does not fit; --pattern-override is blank.",
    );
  }
  if (/[\r\n]/.test(why)) {
    throw new JudgeError(
      "--pattern-override must be one line, because the reason becomes one Pattern override line of the PR body. Pass the reason on one line.",
    );
  }
  if (reasonFault(why) !== undefined) {
    throw new JudgeError(
      "--pattern-override is refused: it has more than one sentence. Pass --pattern-override <one sentence> saying why the ticket's safety pattern does not fit.",
    );
  }
  return [`Pattern override: ${why}`];
}

export function renderPrBody(input: PrBodyInput): PrBody {
  const { pattern, expandStep } = input;
  if (pattern === STAGED_RELEASE && input.stagedReleaseOn !== true) {
    throw new JudgeError(STAGED_RELEASE_OFF);
  }
  if (!declarable(pattern, input)) {
    throw new JudgeError(
      `Unknown safety pattern "${pattern}". Pass --pattern with one of ${PATTERNS.join(", ")}.`,
    );
  }
  if (pattern === "expand-contract" && expandStep === undefined) {
    throw new JudgeError(
      "An expand-contract PR names its merged expand step. Pass --expand-step <PR number> for the merged expand PR, or --expand-step none when this PR is the expand step.",
    );
  }
  if (pattern !== "expand-contract" && expandStep !== undefined) {
    throw new JudgeError(
      `--expand-step applies only to expand-contract, but the pattern is ${pattern}. Drop --expand-step or pass --pattern expand-contract.`,
    );
  }
  const reason = reasonLine(pattern, input.reason);
  const override = patternOverrideLine(input.patternOverride);
  const warnings: string[] = [];
  if (input.closes === true && input.idea !== undefined) {
    warnings.push(
      "Closes with an Idea line: an idea's outcome closes on recorded proof, not on merge (ADR 0079, ADR 0097). Use Refs unless this merge itself delivers the issue.",
    );
  }
  const keyword = input.closes === true ? "Closes" : "Refs";
  const lines = [
    input.issue === undefined ? undefined : `${keyword} #${input.issue}`,
    input.idea === undefined ? undefined : `Idea: ${input.idea}`,
    expandStep === undefined || expandStep === "none"
      ? undefined
      : `Expand step: #${expandStep}`,
    ...reason,
    ...override,
    `Safety pattern: ${pattern}`,
  ].filter((line): line is string => line !== undefined);
  const summary = input.body.trim();
  const declaration = lines.join("\n");
  return {
    body: `${summary === "" ? "" : `${summary}\n\n`}${declaration}\n`,
    warnings,
  };
}
