import type { Fetch } from "./ingest.js";
import type { TicketState } from "./plan-reader.js";

export interface GraphqlAccess {
  token: string | undefined;
  fetch: Fetch;
}

export type Fail = { ok: false; reason: string; fix: string; timedOut: boolean };
export type Reply = { ok: true; body: unknown } | Fail;
export type StateRead = { ok: true; state: TicketState } | Fail;
export type BlockerFact = { url: string; state: TicketState };
export type BlockersRead =
  | { ok: true; links: string[]; facts: BlockerFact[] }
  | Fail;

const API = "https://api.github.com";
const GRAPHQL_URL = `${API}/graphql`;
const REPO_OWNER = "corekraft";
const REPO_NAME = "kore";
const ACCEPT = "application/vnd.github+json";
const BLOCKED_BY_LIMIT = 50;
const BLOCKED_BY_LIMIT_REASON = `GitHub listed more than ${BLOCKED_BY_LIMIT} blocked-by links, the most one read returns (BLOCKED_BY_LIMIT in tools/harness/src/cockpit/plan-tickets-graphql.ts)`;
const QUERY_FIELDS = `state stateReason blockedBy(first: ${BLOCKED_BY_LIMIT}) { totalCount pageInfo { hasNextPage } nodes { url state stateReason } }`;
const REQUEST_LIMIT_MS = 10_000;
export const NETWORK_FIX =
  "Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.";
export const MISSING_ISSUE_FIX =
  "Check that the link in the plan names an issue that exists, and that GITHUB_TOKEN can read it, then run the command again.";
export const BLOCKED_BY_LIMIT_FIX = `Remove blocked-by links that are not needed, or raise BLOCKED_BY_LIMIT in tools/harness/src/cockpit/plan-tickets-graphql.ts, then run the command again.`;
export const UNKNOWN_ANSWER_FIX =
  "GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.";
export const TOKEN_FIX =
  "Read the answer of GitHub: the token is missing, has expired or has no right to read issues, or a rate limit holds it. Check GITHUB_TOKEN, or wait at most one hour, then run the command again.";
export const RATE_LIMIT_FIX =
  "A rate limit of GitHub holds the token. Wait at most one hour, then run the command again.";
export const GITHUB_FAILED_FIX =
  "GitHub failed. Nothing is wrong here. Run the command again in some minutes.";

export function statusFix(status: number): string {
  if (status === 401 || status === 403) {
    return TOKEN_FIX;
  }
  if (status === 429) {
    return RATE_LIMIT_FIX;
  }
  if (status >= 500 && status <= 599) {
    return GITHUB_FAILED_FIX;
  }
  return UNKNOWN_ANSWER_FIX;
}

export async function requestBatch(
  numbers: readonly number[],
  input: GraphqlAccess,
  deadline: number,
): Promise<Reply> {
  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    return failed("the 60 s read limit was reached", NETWORK_FIX, true);
  }
  const limit = Math.min(REQUEST_LIMIT_MS, remaining);
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Reply>((resolve) => {
    timer = setTimeout(() => {
      resolve(failed("the time limit was reached", NETWORK_FIX, true));
      controller.abort();
    }, limit);
  });
  try {
    return await Promise.race([
      rawRequest(numbers, input, controller.signal),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function graphqlQueryOf(numbers: readonly number[]): string {
  const selections = numbers.map(
    (number, index) =>
      `issue${index}: issue(number: ${number}) { ${QUERY_FIELDS} }`,
  );
  return `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${selections.join(" ")} } }`;
}

async function rawRequest(
  numbers: readonly number[],
  input: GraphqlAccess,
  signal: AbortSignal,
): Promise<Reply> {
  const headers: Record<string, string> = {
    accept: ACCEPT,
    "content-type": "application/json",
  };
  if (input.token !== undefined) {
    headers["authorization"] = `Bearer ${input.token}`;
  }
  const requestBody = JSON.stringify({
    query: graphqlQueryOf(numbers),
    variables: { owner: REPO_OWNER, name: REPO_NAME },
  });
  let response: Response;
  try {
    response = await input.fetch(GRAPHQL_URL, {
      method: "POST",
      headers,
      body: requestBody,
      signal,
    });
  } catch (error) {
    if (isNetworkFailure(error, signal)) {
      return failed(messageOf(error), NETWORK_FIX);
    }
    throw error;
  }
  if (response.status !== 200) {
    return failed(`status ${response.status}`, statusFix(response.status));
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      return failed("the answer is not valid JSON", UNKNOWN_ANSWER_FIX);
    }
    if (messageOf(error) === "terminated") {
      return failed(messageOf(error), NETWORK_FIX);
    }
    throw error;
  }
  return record(body) === undefined
    ? failed("the answer is not an object", UNKNOWN_ANSWER_FIX)
    : { ok: true, body };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isNetworkFailure(error: unknown, signal: AbortSignal): boolean {
  if (error instanceof TypeError) {
    return error.message === "fetch failed" || error.message === "terminated";
  }
  return (
    error instanceof Error &&
    error.name === "AbortError" &&
    signal.aborted
  );
}

export function stateOf(fields: Record<string, unknown>): StateRead {
  const state = fields["state"];
  const reason = fields["stateReason"];
  if (state === "OPEN") {
    return { ok: true, state: "open" };
  }
  if (state === "CLOSED") {
    if (reason === "COMPLETED") {
      return { ok: true, state: "completed" };
    }
    if (reason === "NOT_PLANNED" || reason === "DUPLICATE") {
      return { ok: true, state: "not_planned" };
    }
    return failed(
      "the closed answer has no state reason",
      UNKNOWN_ANSWER_FIX,
    );
  }
  return failed("the answer has no state", UNKNOWN_ANSWER_FIX);
}

export function blockersOf(fields: Record<string, unknown>): BlockersRead {
  const blockedBy = record(fields["blockedBy"]);
  if (blockedBy === undefined) {
    return failed("the answer has no blocked-by links", UNKNOWN_ANSWER_FIX);
  }
  const pageInfo = record(blockedBy["pageInfo"]);
  if (pageInfo?.["hasNextPage"] === true) {
    return failed(BLOCKED_BY_LIMIT_REASON, BLOCKED_BY_LIMIT_FIX);
  }
  const nodes = blockedBy["nodes"];
  if (!Array.isArray(nodes)) {
    return failed("the blocked-by nodes are not a list", UNKNOWN_ANSWER_FIX);
  }
  const links: string[] = [];
  const facts: BlockerFact[] = [];
  for (const node of nodes) {
    const item = record(node);
    if (item === undefined) {
      return failed("a blocked-by entry is not an object", UNKNOWN_ANSWER_FIX);
    }
    const url = item["url"];
    if (typeof url !== "string") {
      return failed("a blocked-by entry has no url", UNKNOWN_ANSWER_FIX);
    }
    const state = stateOf(item);
    if (!state.ok) {
      return failed(
        `a blocked-by entry cannot be read because ${state.reason}`,
        state.fix,
      );
    }
    links.push(url);
    facts.push({ url, state: state.state });
  }
  return { ok: true, links, facts };
}

export function errorsOf(
  body: Record<string, unknown> | undefined,
): Record<string, unknown>[] {
  const errors = body?.["errors"];
  if (!Array.isArray(errors)) {
    return [];
  }
  return errors.flatMap((error) => {
    const fields = record(error);
    return fields === undefined ? [] : [fields];
  });
}

export function aliasFailureReason(
  errors: readonly Record<string, unknown>[],
  alias: string,
): string | undefined {
  const matched = errors.filter((error) => {
    const path = error["path"];
    return Array.isArray(path) && path.includes(alias);
  });
  return errorMessages(matched.length > 0 ? matched : errors);
}

export function errorMessages(
  errors: readonly Record<string, unknown>[],
): string | undefined {
  if (errors.length === 0) {
    return undefined;
  }
  return errors
    .map((error) => {
      const message = error["message"];
      return typeof message === "string" ? message : "an unnamed error";
    })
    .join("; ");
}

export function failed(
  reason: string,
  fix: string,
  timedOut = false,
): Fail {
  return { ok: false, reason, fix, timedOut };
}

export function record(
  value: unknown,
): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
