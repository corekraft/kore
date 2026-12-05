import type { DecisionBrief } from "./brief.js";

const OPTIONS = /^### Options[ \t]*\n([\s\S]*?)(?=\n### |$(?![\s\S]))/m;

export function matchedText(
  body: string,
  brief: Pick<DecisionBrief, "question" | "recommendation">,
  charterOn: boolean,
): string {
  const asked = `${brief.question}\n${brief.recommendation}`;
  if (!charterOn) {
    return asked;
  }
  const options = OPTIONS.exec(body.replace(/\r\n/g, "\n"))?.[1]?.trim() ?? "";
  return `${asked}\n${options}`;
}
