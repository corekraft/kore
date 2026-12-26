import { BRIEF_FIELDS, type DecisionBrief } from "./brief.js";
import type { MatchParts } from "./matcher.js";

const OPTIONS = /^### Options[ \t]*\n([\s\S]*?)(?=\n### |$(?![\s\S]))/m;

const FIELD_HEADINGS = new Set<string>(
  BRIEF_FIELDS.map((field) => field.heading),
);

const HEADING = /^### (.+?)\s*$/;

function optionsOf(body: string): string {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const start = lines.findIndex((line) => /^### Options[ \t]*$/.test(line));
  if (start === -1) {
    return "";
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => {
    const heading = HEADING.exec(line)?.[1];
    return heading !== undefined && FIELD_HEADINGS.has(heading);
  });
  return (end === -1 ? rest : rest.slice(0, end)).join("\n").trim();
}

function mainOptionsOf(body: string): string {
  return OPTIONS.exec(body.replace(/\r\n/g, "\n"))?.[1]?.trim() ?? "";
}

export function matchedParts(
  body: string,
  brief: Pick<DecisionBrief, "question" | "recommendation">,
  charterOn: boolean,
  readAllOptions = false,
): MatchParts {
  if (!charterOn) {
    return { question: brief.question, other: [brief.recommendation] };
  }
  const options = readAllOptions ? optionsOf(body) : mainOptionsOf(body);
  return {
    question: brief.question,
    other:
      options === "" ? [brief.recommendation] : [brief.recommendation, options],
  };
}

export function joinedText({ question, other }: MatchParts): string {
  return `${question}\n${other.join("\n")}`;
}

export function matchedText(
  body: string,
  brief: Pick<DecisionBrief, "question" | "recommendation">,
  charterOn: boolean,
  readAllOptions = false,
): string {
  return joinedText(matchedParts(body, brief, charterOn, readAllOptions));
}
