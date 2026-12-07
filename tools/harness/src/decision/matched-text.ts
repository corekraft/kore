import { BRIEF_FIELDS, type DecisionBrief } from "./brief.js";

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

export function matchedText(
  body: string,
  brief: Pick<DecisionBrief, "question" | "recommendation">,
  charterOn: boolean,
): string {
  const asked = `${brief.question}\n${brief.recommendation}`;
  if (!charterOn) {
    return asked;
  }
  return `${asked}\n${optionsOf(body)}`;
}
