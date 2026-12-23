import { isRecord } from "./mandate-pulls.js";

export interface CountReply {
  status: number;
  body: unknown;
}

export interface TicketCounts {
  closed: number;
  total: number;
}

const COUNTS_QUERY = `query ($closed: String!, $total: String!) {
  closed: search(query: $closed, type: ISSUE, first: 1) { issueCount }
  total: search(query: $total, type: ISSUE, first: 1) { issueCount }
}`;

export function countsQueryBody(repo: string, label: string): string {
  return JSON.stringify({
    query: COUNTS_QUERY,
    variables: {
      closed: `repo:${repo} is:issue is:closed label:"${label}"`,
      total: `repo:${repo} is:issue label:"${label}"`,
    },
  });
}

export function countsOf(body: unknown): TicketCounts | null {
  const data = isRecord(body) && isRecord(body.data) ? body.data : {};
  const closed = data.closed;
  const total = data.total;
  if (
    !isRecord(closed) ||
    !isRecord(total) ||
    typeof closed.issueCount !== "number" ||
    typeof total.issueCount !== "number"
  ) {
    return null;
  }
  return { closed: closed.issueCount, total: total.issueCount };
}

export function countFailureOf(
  label: string,
  reply: CountReply | null,
  repo: string,
): string {
  const what = `The ticket counts of ${label} are unknown`;
  if (reply === null) {
    return `${what}: the request to GitHub failed. Check the network from this host, then run the command again.`;
  }
  if (reply.status === 429 || isRateLimit(reply.body)) {
    return `${what}: the rate limit is spent (GitHub answered ${reply.status}). Each label takes one count query. Wait a minute, then run the command again.`;
  }
  if (reply.status === 403) {
    return `${what}: GitHub refused the count query (403). Check that GITHUB_TOKEN can read ${repo}, then run the command again.`;
  }
  if (reply.status === 200) {
    return `${what}: GitHub returned an error in its answer. Run the command again. If it repeats, check the query in tools/harness/src/cockpit/mandate-github-counts.ts.`;
  }
  return `${what}: GitHub answered ${reply.status} to the count query. Run the command again.`;
}

function isRateLimit(body: unknown): boolean {
  if (!isRecord(body)) {
    return false;
  }
  if (typeof body.message === "string" && /rate limit/iu.test(body.message)) {
    return true;
  }
  const errors: unknown = body.errors;
  return (
    Array.isArray(errors) &&
    errors.some(
      (error: unknown) =>
        isRecord(error) &&
        (error.type === "RATE_LIMITED" ||
          (typeof error.message === "string" &&
            /rate limit/iu.test(error.message))),
    )
  );
}
