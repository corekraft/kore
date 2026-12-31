import { afterEach, describe, expect, it, vi } from "vitest";
import type { Fetch } from "./ingest.js";
import { ticketFactsOf } from "./plan-tickets.js";

const TOKEN = "read-token-for-test";

const link = (issue: number) =>
  `https://github.com/corekraft/kore/issues/${issue}`;
const api = (path: string) =>
  `https://api.github.com/repos/corekraft/kore/${path}`;
const issueApi = (issue: number) => api(`issues/${issue}`);
const blockedByApi = (issue: number) =>
  api(`issues/${issue}/dependencies/blocked_by`);

const issueFailure = (issue: number, reason: string) =>
  `Could not read issue #${issue} from GitHub (${reason}). The plan uses the tick box of that ticket instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;

const blockersFailure = (issue: number, reason: string) =>
  `Could not read the blocked-by links of issue #${issue} from GitHub (${reason}). The ticket keeps its state, and its blockers stay unknown. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;

const timeLimitNotice = (count: number) =>
  `Could not read ${count} plan ticket${count === 1 ? "" : "s"} from GitHub within the 10 s request limit or the 60 s read limit. The plan uses the tick box of each ticket whose state was not read, and a ticket whose blocked-by links were not read keeps its state with blocked-by links unknown. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;

interface Route {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

const issue = (state: string, state_reason: string | null): Route => ({
  status: 200,
  body: { state, state_reason },
});

const blockers = (numbers: number[]): Route => ({
  status: 200,
  body: numbers.map((number) => ({ number })),
});

function responseOf(route: Route): Response {
  return new Response(JSON.stringify(route.body ?? {}), {
    status: route.status,
    ...(route.headers === undefined ? {} : { headers: route.headers }),
  });
}

function fixture(routes: Record<string, Route>) {
  const calls: string[] = [];
  const fetch: Fetch = async (input) => {
    const url = input.toString();
    calls.push(url);
    const route = routes[url];
    if (route === undefined) {
      throw new Error(`no fixture for ${url}`);
    }
    return responseOf(route);
  };
  return { fetch, calls };
}

function neverUntilAborted(init?: RequestInit): Promise<Response> {
  return new Promise((_resolve, reject) => {
    const signal = init?.signal;
    if (signal === undefined || signal === null) {
      return;
    }
    if (signal.aborted) {
      reject(new DOMException("aborted", "AbortError"));
      return;
    }
    signal.addEventListener(
      "abort",
      () => reject(new DOMException("aborted", "AbortError")),
      { once: true },
    );
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("ticketFactsOf keeps the warning text and order for current failures", () => {
  it("keeps non-timeout warnings in plan order and adds one counted notice for a timeout", async () => {
    vi.useFakeTimers();
    const otherHost = "https://other.example.test/blocked-by?page=2";
    const routes: Record<string, Route> = {
      [issueApi(9101)]: { status: 500 },
      [issueApi(9102)]: { status: 403 },
      [issueApi(9103)]: { status: 429 },
      [issueApi(9104)]: { status: 200, body: {} },
      [issueApi(9105)]: issue("open", null),
      [blockedByApi(9105)]: {
        status: 200,
        body: [],
        headers: { link: `<${otherHost}>; rel="next"` },
      },
    };
    const fetch: Fetch = (input, init) => {
      const url = input.toString();
      if (url === issueApi(9106)) {
        return neverUntilAborted(init);
      }
      const route = routes[url];
      if (route === undefined) {
        return Promise.reject(new Error(`no fixture for ${url}`));
      }
      return Promise.resolve(responseOf(route));
    };
    const plan = [9101, 9102, 9103, 9104, 9105, 9106]
      .map((number) => `- [ ] [Issue ${number}](${link(number)})`)
      .join("\n");
    const warnings: string[] = [];
    let resolved = false;
    const pending = ticketFactsOf([plan], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    }).then((facts) => {
      resolved = true;
      return facts;
    });

    await vi.advanceTimersByTimeAsync(10_000);
    expect(resolved).toBe(true);
    const facts = await pending;

    expect({ facts: [...facts.entries()], warnings }).toEqual({
      facts: [[link(9105), { state: "open", blockedBy: null }]],
      warnings: [
        issueFailure(9101, "status 500"),
        issueFailure(9102, "status 403"),
        issueFailure(9103, "status 429"),
        issueFailure(9104, "the answer has no state"),
        blockersFailure(
          9105,
          "the next page link does not start with https://api.github.com/",
        ),
        timeLimitNotice(1),
      ],
    });
  });
});

describe("ticketFactsOf retries nothing and caches nothing", () => {
  it("makes one request for a failed issue read and reads no blocked-by links", async () => {
    const warnings: string[] = [];
    const { fetch, calls } = fixture({ [issueApi(9201)]: { status: 500 } });

    const facts = await ticketFactsOf([`- [ ] [Open](${link(9201)})`], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    expect({
      facts: [...facts.entries()],
      calls,
      warnings,
    }).toEqual({
      facts: [],
      calls: [issueApi(9201)],
      warnings: [issueFailure(9201, "status 500")],
    });
  });

  it("reads the same issue again on a second call", async () => {
    const { fetch, calls } = fixture({
      [issueApi(9202)]: issue("open", null),
      [blockedByApi(9202)]: blockers([]),
    });
    const warnings: string[] = [];
    const read = () =>
      ticketFactsOf([`- [ ] [One](${link(9202)})`], {
        token: TOKEN,
        fetch,
        warn: (line) => warnings.push(line),
      });

    const first = await read();
    const second = await read();

    expect({
      first: [...first.entries()],
      second: [...second.entries()],
      calls,
      warnings,
    }).toEqual({
      first: [[link(9202), { state: "open", blockedBy: [] }]],
      second: [[link(9202), { state: "open", blockedBy: [] }]],
      calls: [
        issueApi(9202),
        blockedByApi(9202),
        issueApi(9202),
        blockedByApi(9202),
      ],
      warnings: [],
    });
  });
});
