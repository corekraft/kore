export interface Reply {
  status: number;
  body: unknown;
}

export function capWarningOf(label: string): string {
  return `The last merge of ${label} is unknown: the merged pull requests of the last 30 days, read in five pages of 100, do not reach back to a merge of ${label}. The reader stops at five pages to keep within the GitHub rate limit. Change the page cap in tools/harness/src/cockpit/mandate-github.ts only after a rate-limit check, then run the command again.`;
}
