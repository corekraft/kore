export const VERDICT_HEAD_LENGTH = 8;

export const VERDICT_LINE = /^\s*principles-review:\s*(.*)$/im;

export const NAMED_HEAD = /\bhead\s+([0-9a-f]{7,40})\b/i;

export const TRAILING_HEAD = /\s*\(?\bhead\s+[0-9a-f]{7,40}\)?\s*$/i;

export function verdictText(count: number): string {
  return count === 0 ? "No violations." : `${count} violations`;
}

export function reviewBody(
  headSha: string,
  findings: readonly string[],
): string {
  const head = headSha.slice(0, VERDICT_HEAD_LENGTH);
  return [
    `principles-review: ${verdictText(findings.length)} (head ${head})`,
    ...findings.map((finding) => `- ${finding}`),
  ].join("\n");
}
