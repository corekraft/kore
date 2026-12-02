import { PATTERNS } from "./declaration.js";
import { JudgeError } from "./errors.js";

export interface PrBodyInput {
  body: string;
  pattern: string;
  issue?: number;
  closes?: boolean;
  idea?: string;
  expandStep?: number | "none";
}

export interface PrBody {
  body: string;
  warnings: string[];
}

export function renderPrBody(input: PrBodyInput): PrBody {
  const { pattern, expandStep } = input;
  if (!(PATTERNS as readonly string[]).includes(pattern)) {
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
    `Safety pattern: ${pattern}`,
  ].filter((line): line is string => line !== undefined);
  const summary = input.body.trim();
  const declaration = lines.join("\n");
  return {
    body: `${summary === "" ? "" : `${summary}\n\n`}${declaration}\n`,
    warnings,
  };
}
