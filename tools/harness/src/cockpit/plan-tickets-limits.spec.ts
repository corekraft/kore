import { afterEach, describe, expect, it, vi } from "vitest";
import type { Fetch } from "./ingest.js";
import { readPlan } from "./plan-reader.js";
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

async function afterTicks(count: number): Promise<void> {
  for (let tick = 0; tick < count; tick += 1) {
    await Promise.resolve();
  }
}

afterEach(() => {
  vi.useRealTimers();
});

describe("ticketFactsOf reads at most 8 issues at the same time", () => {
  it("keeps the same facts and notice order as a one-after-the-other read", async () => {
    const routes: Record<string, Route> = {
      [issueApi(2)]: { status: 500 },
      [issueApi(10)]: { status: 403 },
      [issueApi(20)]: issue("open", null),
    };
    for (const number of [1, 3, 4, 5, 6, 7, 8, 9, 11, 12]) {
      routes[issueApi(number)] = issue("open", null);
      routes[blockedByApi(number)] = blockers(number === 5 ? [20] : []);
    }
    let inFlight = 0;
    let maxInFlight = 0;
    const calls: string[] = [];
    const fetch: Fetch = async (input) => {
      const url = input.toString();
      calls.push(url);
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      try {
        const issueNumber = Number(
          /\/issues\/(\d+)(?:\/dependencies\/blocked_by)?$/u.exec(url)?.[1],
        );
        await afterTicks(issueNumber <= 12 ? 13 - issueNumber : 1);
        const route = routes[url];
        if (route === undefined) {
          throw new Error(`no fixture for ${url}`);
        }
        return responseOf(route);
      } finally {
        inFlight -= 1;
      }
    };
    const plan = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
      .map((number) => `- [ ] [Issue ${number}](${link(number)})`)
      .join("\n");
    const warnings: string[] = [];

    const facts = await ticketFactsOf([plan], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    expect({
      maxInFlight,
      calls: calls.length,
      facts: [...facts.entries()],
      warnings,
    }).toEqual({
      maxInFlight: 8,
      calls: 23,
      facts: [
        [link(1), { state: "open", blockedBy: [] }],
        [link(3), { state: "open", blockedBy: [] }],
        [link(4), { state: "open", blockedBy: [] }],
        [link(5), { state: "open", blockedBy: [link(20)] }],
        [link(6), { state: "open", blockedBy: [] }],
        [link(7), { state: "open", blockedBy: [] }],
        [link(8), { state: "open", blockedBy: [] }],
        [link(9), { state: "open", blockedBy: [] }],
        [link(11), { state: "open", blockedBy: [] }],
        [link(12), { state: "open", blockedBy: [] }],
        [link(20), { state: "open", blockedBy: [] }],
      ],
      warnings: [issueFailure(2, "status 500"), issueFailure(10, "status 403")],
    });
  });
});

describe("ticketFactsOf ends each request after 10 seconds", () => {
  it("uses the tick box, keeps unknown blockers unknown and sends one counted notice", async () => {
    vi.useFakeTimers();
    const calls: string[] = [];
    const fetch: Fetch = (input, init) => {
      const url = input.toString();
      calls.push(url);
      if (url === issueApi(9002)) {
        return Promise.resolve(responseOf(issue("open", null)));
      }
      return neverUntilAborted(init);
    };
    const plan = [
      "## Step 1: Tick",
      "",
      `- [x] [Maybe done](${link(9001)})`,
      "",
      "## Step 2: Block",
      "",
      `- [ ] [Open](${link(9002)})`,
      "",
    ].join("\n");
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

    await vi.advanceTimersByTimeAsync(9_999);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(resolved).toBe(true);

    const facts = await pending;
    const reading = readPlan(plan, facts);
    expect({
      facts: [...facts.entries()],
      steps: reading.steps.map((step) => ({
        state: step.state,
        reason: step.reason,
      })),
      warnings,
      calls: [...calls].sort(),
    }).toEqual({
      facts: [[link(9002), { state: "open", blockedBy: null }]],
      steps: [
        { state: "done", reason: null },
        { state: "blocked", reason: "blocked-by links unknown" },
      ],
      warnings: [timeLimitNotice(2)],
      calls: [issueApi(9001), issueApi(9002), blockedByApi(9002)].sort(),
    });
  });
});

describe("ticketFactsOf ends the whole read after 60 seconds", () => {
  it("starts no request at the limit and counts every unread ticket in one notice", async () => {
    vi.useFakeTimers();
    const numbers = Array.from({ length: 49 }, (_value, index) => index + 1);
    const plan = numbers
      .map((number) => `- [ ] [Issue ${number}](${link(number)})`)
      .join("\n");
    const calls: string[] = [];
    const fetch: Fetch = (input, init) => {
      calls.push(input.toString());
      return neverUntilAborted(init);
    };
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

    await vi.advanceTimersByTimeAsync(59_999);
    expect(resolved).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(resolved).toBe(true);

    const facts = await pending;
    expect({
      facts: [...facts.entries()],
      warnings,
      callCount: calls.length,
      requested: [...calls].sort(),
    }).toEqual({
      facts: [],
      warnings: [timeLimitNotice(49)],
      callCount: 48,
      requested: numbers.slice(0, 48).map(issueApi).sort(),
    });
  });
});
