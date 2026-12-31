import { describe, expect, it, vi } from "vitest";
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

interface Route {
  status: number;
  body?: unknown;
}

function fixture(routes: Record<string, Route | Error>) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch: Fetch = async (input, init) => {
    const url = input.toString();
    calls.push({
      url,
      headers: { ...(init?.headers as Record<string, string>) },
    });
    const route = routes[url];
    if (route === undefined) {
      throw new Error(`no fixture for ${url}`);
    }
    if (route instanceof Error) {
      throw route;
    }
    return new Response(JSON.stringify(route.body ?? {}), {
      status: route.status,
    });
  };
  return { fetch, calls };
}

const issue = (state: string, state_reason: string | null): Route => ({
  status: 200,
  body: { state, state_reason },
});

const blockers = (numbers: number[]): Route => ({
  status: 200,
  body: numbers.map((number) => ({ number })),
});

describe("ticketFactsOf reads completed, open and not-planned states from GitHub", () => {
  it("sends the token as bearer token and reads each issue and its blocked-by links once", async () => {
    const { fetch, calls } = fixture({
      [issueApi(7001)]: issue("closed", "completed"),
      [blockedByApi(7001)]: blockers([]),
      [issueApi(7002)]: issue("open", null),
      [blockedByApi(7002)]: blockers([]),
      [issueApi(7003)]: issue("closed", "not_planned"),
      [blockedByApi(7003)]: blockers([]),
    });
    const plan = [7001, 7002, 7003]
      .map((number) => `- [ ] [Issue ${number}](${link(number)})`)
      .join("\n");

    const facts = await ticketFactsOf([plan], {
      token: TOKEN,
      fetch,
      warn: () => undefined,
    });

    expect([...facts.entries()]).toEqual([
      [link(7001), { state: "completed", blockedBy: [] }],
      [link(7002), { state: "open", blockedBy: [] }],
      [link(7003), { state: "not_planned", blockedBy: [] }],
    ]);
    const byUrl = <T extends { url: string }>(rows: T[]) =>
      rows.toSorted((a, b) => a.url.localeCompare(b.url));
    expect(
      byUrl(
        calls.map((call) => ({
          url: call.url,
          authorization: call.headers.authorization,
          accept: call.headers.accept,
        })),
      ),
    ).toEqual(
      byUrl(
        [7001, 7002, 7003].flatMap((number) =>
          [issueApi(number), blockedByApi(number)].map((url) => ({
            url,
            authorization: `Bearer ${TOKEN}`,
            accept: "application/vnd.github+json",
          })),
        ),
      ),
    );
  });
});

describe("ticketFactsOf reads a duplicate closed ticket as not planned", () => {
  it("reads state_reason duplicate as not_planned with no warning", async () => {
    const warnings: string[] = [];
    const { fetch } = fixture({
      [issueApi(7601)]: issue("closed", "duplicate"),
      [blockedByApi(7601)]: blockers([]),
    });

    const facts = await ticketFactsOf([`- [ ] [Dropped](${link(7601)})`], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    expect({ facts: [...facts.entries()], warnings }).toEqual({
      facts: [[link(7601), { state: "not_planned", blockedBy: [] }]],
      warnings: [],
    });
  });
});

describe("ticketFactsOf reads the blocked-by links and the state of each blocker", () => {
  it("reads the blocker state from GitHub when the blocked-by links name one", async () => {
    const { fetch, calls } = fixture({
      [issueApi(7101)]: issue("open", null),
      [blockedByApi(7101)]: blockers([7102]),
      [issueApi(7102)]: issue("open", null),
    });

    const facts = await ticketFactsOf([`- [ ] [One](${link(7101)})`], {
      token: TOKEN,
      fetch,
      warn: () => undefined,
    });

    expect([...facts.entries()]).toEqual([
      [link(7101), { state: "open", blockedBy: [link(7102)] }],
      [link(7102), { state: "open", blockedBy: [] }],
    ]);
    expect(calls.map((call) => call.url)).toEqual([
      issueApi(7101),
      blockedByApi(7101),
      issueApi(7102),
    ]);
  });
});

describe("ticketFactsOf falls back to the box when the issue read fails", () => {
  it("warns and omits a ticket when the fetch throws or the status is not 200", async () => {
    for (const [number, route, reason] of [
      [7201, new Error("network down"), "network down"],
      [7202, { status: 500 }, "status 500"],
    ] as const) {
      const warnings: string[] = [];
      const { fetch, calls } = fixture({ [issueApi(number)]: route });

      const facts = await ticketFactsOf([`- [ ] [Open](${link(number)})`], {
        token: TOKEN,
        fetch,
        warn: (line) => warnings.push(line),
      });

      expect({
        facts: [...facts.entries()],
        calls: calls.map((call) => call.url),
        warnings,
      }).toEqual({
        facts: [],
        calls: [issueApi(number)],
        warnings: [issueFailure(number, reason)],
      });
    }
  });

  it("warns and omits a ticket when the answer has no state or no state reason", async () => {
    for (const [number, route, reason] of [
      [7203, { status: 200, body: {} }, "the answer has no state"],
      [7302, issue("closed", null), "the closed answer has no state reason"],
    ] as const) {
      const warnings: string[] = [];
      const { fetch } = fixture({ [issueApi(number)]: route });

      const facts = await ticketFactsOf([`- [ ] [Open](${link(number)})`], {
        token: TOKEN,
        fetch,
        warn: (line) => warnings.push(line),
      });

      expect({ facts: [...facts.entries()], warnings }).toEqual({
        facts: [],
        warnings: [issueFailure(number, reason)],
      });
    }
  });
});

describe("ticketFactsOf keeps the ticket state when the blocked-by read fails", () => {
  it("warns and reads no blockers when the blocked-by read has a failure status", async () => {
    const warnings: string[] = [];
    const { fetch, calls } = fixture({
      [issueApi(7301)]: issue("closed", "completed"),
      [blockedByApi(7301)]: { status: 404 },
    });

    const facts = await ticketFactsOf([`- [ ] [Done](${link(7301)})`], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    expect({
      facts: [...facts.entries()],
      calls: calls.map((call) => call.url),
      warnings,
    }).toEqual({
      facts: [[link(7301), { state: "completed", blockedBy: null }]],
      calls: [issueApi(7301), blockedByApi(7301)],
      warnings: [blockersFailure(7301, "status 404")],
    });
  });

  it("warns and reads no blockers when the blocked-by answer is not a list or lacks a number", async () => {
    for (const [number, body, reason] of [
      [7401, {}, "the answer is not a list"],
      [7402, [{ name: "no number" }], "a blocked-by entry has no number"],
    ] as const) {
      const warnings: string[] = [];
      const { fetch } = fixture({
        [issueApi(number)]: issue("open", null),
        [blockedByApi(number)]: { status: 200, body },
      });

      const facts = await ticketFactsOf([`- [ ] [Open](${link(number)})`], {
        token: TOKEN,
        fetch,
        warn: (line) => warnings.push(line),
      });

      expect({ facts: [...facts.entries()], warnings }).toEqual({
        facts: [[link(number), { state: "open", blockedBy: null }]],
        warnings: [blockersFailure(number, reason)],
      });
    }
  });
});

describe("ticketFactsOf reads repeated links once and skips links it can not read", () => {
  it("sends no authorization header when no token is set and reads a repeated link once", async () => {
    const { fetch, calls } = fixture({
      [issueApi(7501)]: issue("open", null),
      [blockedByApi(7501)]: blockers([]),
    });

    const facts = await ticketFactsOf(
      [`- [ ] [One](${link(7501)})`, `- [ ] [Again](${link(7501)})`],
      { token: undefined, fetch, warn: () => undefined },
    );

    expect({
      facts: [...facts.entries()],
      calls: calls.map((call) => ({
        url: call.url,
        authorization: call.headers.authorization,
      })),
    }).toEqual({
      facts: [[link(7501), { state: "open", blockedBy: [] }]],
      calls: [
        { url: issueApi(7501), authorization: undefined },
        { url: blockedByApi(7501), authorization: undefined },
      ],
    });
  });

  it("leaves pull request links and links outside corekraft/kore to their plan boxes", async () => {
    const fetch = vi.fn<Fetch>();
    const warnings: string[] = [];

    const facts = await ticketFactsOf(
      [
        "- [x] [Pull](https://github.com/corekraft/undercurrent/pull/114)",
        "- [ ] [Elsewhere](https://github.com/corekraft/harbor/issues/12)",
      ],
      { token: TOKEN, fetch, warn: (line) => warnings.push(line) },
    );

    expect([...facts.entries()]).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
    expect(warnings).toEqual([]);
  });
});
