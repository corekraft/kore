import type { Fetch } from "./ingest.js";

export const TOKEN = "read-token-for-test";
export const GRAPHQL_URL = "https://api.github.com/graphql";

export const link = (issue: number) =>
  `https://github.com/corekraft/kore/issues/${issue}`;

export const issueFailure = (issue: number, reason: string) =>
  `Could not read issue #${issue} from GitHub (${reason}). The plan uses the tick box of that ticket instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;

export const blockersFailure = (issue: number, reason: string) =>
  `Could not read the blocked-by links of issue #${issue} from GitHub (${reason}). The ticket keeps its state, and its blockers stay unknown. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;

export const BLOCKED_BY_LIMIT_REASON =
  "GitHub listed more than 50 blocked-by links, the most one read returns (BLOCKED_BY_LIMIT in tools/harness/src/cockpit/plan-tickets-graphql.ts)";

export interface BlockerNode {
  url: string;
  state: string;
  stateReason: string | null;
}

export const blockerNode = (
  url: string,
  state = "OPEN",
  stateReason: string | null = null,
): BlockerNode => ({ url, state, stateReason });

export const issueNode = (
  state: string,
  stateReason: string | null,
  blockedBy: BlockerNode[] = [],
  hasNextPage = false,
) => ({
  state,
  stateReason,
  blockedBy: {
    totalCount: blockedBy.length,
    pageInfo: { hasNextPage },
    nodes: blockedBy,
  },
});

export const openNode = (blockedBy: BlockerNode[] = [], hasNextPage = false) =>
  issueNode("OPEN", null, blockedBy, hasNextPage);

export const closedNode = (
  stateReason: string | null,
  blockedBy: BlockerNode[] = [],
  hasNextPage = false,
) => issueNode("CLOSED", stateReason, blockedBy, hasNextPage);

export const planOf = (numbers: number[], box = "- [ ]") =>
  numbers.map((number) => `${box} [Issue ${number}](${link(number)})`).join("\n");

export interface GraphqlCall {
  url: string;
  headers: Record<string, string>;
  query: string;
  variables: unknown;
}

export function numbersOf(query: string): number[] {
  return [...query.matchAll(/issue\d+: issue\(number: (\d+)\)/gu)].map(
    (match) => Number(match[1]),
  );
}

function aliasNumbersOf(query: string): Record<string, number> {
  return Object.fromEntries(
    [...query.matchAll(/issue\d+: issue\(number: (\d+)\)/gu)].map((match) => [
      /^(issue\d+)/u.exec(match[0])?.[1] ?? "",
      Number(match[1]),
    ]),
  );
}

type Entry = { node: unknown } | { error: string } | null;

export interface Answer {
  status?: number;
  issues?: Record<number, Entry>;
}

function requestOf(init?: RequestInit): {
  headers: Record<string, string>;
  query: string;
  variables: unknown;
} {
  const rawBody = typeof init?.body === "string" ? init.body : "{}";
  const parsed = JSON.parse(rawBody) as {
    query?: string;
    variables?: unknown;
  };
  return {
    headers: { ...(init?.headers as Record<string, string>) },
    query: parsed.query ?? "",
    variables: parsed.variables,
  };
}

function repositoryFor(
  query: string,
  issues: Record<number, Entry> | undefined,
): { repository: Record<string, unknown>; errors: unknown[] } {
  const repository: Record<string, unknown> = {};
  const errors: unknown[] = [];
  for (const [alias, number] of Object.entries(aliasNumbersOf(query))) {
    const entry = issues?.[number] ?? { node: openNode() };
    if (entry !== null && "node" in entry) {
      repository[alias] = entry.node;
      continue;
    }
    repository[alias] = null;
    errors.push({
      type: "NOT_FOUND",
      path: ["repository", alias],
      message:
        (entry !== null && "error" in entry ? entry.error : undefined) ??
        `Could not resolve to an Issue with the number of ${number}.`,
    });
  }
  return { repository, errors };
}

export function graphqlFixture(
  answerFor: (numbers: number[]) => Answer = () => ({}),
) {
  const calls: GraphqlCall[] = [];
  const fetch: Fetch = async (input, init) => {
    const url = input.toString();
    const request = requestOf(init);
    calls.push({ url, ...request });
    const answer = answerFor(numbersOf(request.query));
    if (answer.status !== undefined && answer.status !== 200) {
      return new Response(JSON.stringify({ message: "refused" }), {
        status: answer.status,
      });
    }
    const { repository, errors } = repositoryFor(
      request.query,
      answer.issues,
    );
    return new Response(
      JSON.stringify({
        data: { repository },
        ...(errors.length === 0 ? {} : { errors }),
      }),
      { status: 200 },
    );
  };
  return { fetch, calls };
}
