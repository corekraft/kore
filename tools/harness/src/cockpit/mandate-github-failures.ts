import { isRecord } from "./mandate-pulls.js";

export interface Reply {
  status: number;
  body: unknown;
}

export function countFailureOf(
  label: string,
  reply: Reply | null,
  repo: string,
): string {
  const what = `The ticket counts of ${label} are unknown`;
  if (reply === null) {
    return `${what}: the request to GitHub failed. Check the network from this host, then run the command again.`;
  }
  if (
    reply.status === 429 ||
    (reply.status === 403 && isRateLimit(reply.body))
  ) {
    return `${what}: the search rate limit is spent (GitHub answered ${reply.status}). Each label takes two issue searches. Wait a minute, then run the command again.`;
  }
  if (reply.status === 403) {
    return `${what}: GitHub refused the issue search (403). Check that GITHUB_TOKEN can read ${repo}, then run the command again.`;
  }
  return `${what}: GitHub answered ${reply.status} to the issue search without a count. Run the command again. If it repeats, check the query in tools/harness/src/cockpit/mandate-github.ts.`;
}

export function capWarningOf(label: string): string {
  return `The last merge of ${label} is unknown: the merged pull requests of the last 30 days, read in five pages of 100, do not reach back to a merge of ${label}. The reader stops at five pages to keep within the GitHub rate limit. Change the page cap in tools/harness/src/cockpit/mandate-github.ts only after a rate-limit check, then run the command again.`;
}

function isRateLimit(body: unknown): boolean {
  return (
    isRecord(body) &&
    typeof body.message === "string" &&
    /rate limit/iu.test(body.message)
  );
}
