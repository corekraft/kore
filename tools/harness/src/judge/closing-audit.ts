import type { AuditFinding } from "./file-length.js";

export const CLOSING_ITEM = "closing-keyword";

const FILE = "PR body";

const CLOSING =
  /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?):?\s+((?:[\w.-]+\/[\w.-]+)?#\d+)\b/gi;

const COMMENT = /<!--[\s\S]*?-->/g;

export function closingAudit(
  body: string,
  idea: string | undefined,
): AuditFinding[] {
  if (idea === undefined) {
    return [];
  }
  const visible = body.replace(COMMENT, "");
  return [...visible.matchAll(CLOSING)].map((match) => {
    const reference = match[1] ?? "";
    return {
      item: CLOSING_ITEM,
      file: FILE,
      detail: match[0],
      fix: `replace it with Refs ${reference} (ADR 0097)`,
    };
  });
}
