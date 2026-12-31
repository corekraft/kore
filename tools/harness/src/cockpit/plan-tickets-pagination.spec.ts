import { describe, expect, it } from "vitest";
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

const blockersFailure = (issue: number, reason: string) =>
  `Could not read the blocked-by links of issue #${issue} from GitHub (${reason}). The ticket keeps its state, and its blockers stay unknown. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;

interface Route {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

const issue = (state: string, state_reason: string | null): Route => ({
  status: 200,
  body: { state, state_reason },
});

const nextPage = (url: string, body: unknown[]): Route => ({
  status: 200,
  body,
  headers: { link: `<${url}>; rel="next"` },
});

function fixture(routes: Record<string, Route>) {
  const calls: string[] = [];
  const fetch: Fetch = async (input) => {
    const url = input.toString();
    calls.push(url);
    const route = routes[url];
    if (route === undefined) {
      throw new Error(`no fixture for ${url}`);
    }
    return new Response(JSON.stringify(route.body ?? {}), {
      status: route.status,
      ...(route.headers === undefined ? {} : { headers: route.headers }),
    });
  };
  return { fetch, calls };
}

async function readFacts(plan: string, fetch: Fetch) {
  const warnings: string[] = [];
  const facts = await ticketFactsOf([plan], {
    token: TOKEN,
    fetch,
    warn: (line) => warnings.push(line),
  });
  return { facts, entries: [...facts.entries()], warnings };
}

describe("ticketFactsOf follows the next link of the blocked-by answer", () => {
  it("reads an open blocker on page 2 and reads the step as blocked", async () => {
    const page2 = `${blockedByApi(8100)}?page=2`;
    const { fetch, calls } = fixture({
      [issueApi(8100)]: issue("open", null),
      [blockedByApi(8100)]: nextPage(page2, [{ number: 8101 }]),
      [page2]: { status: 200, body: [{ number: 8102 }] },
      [issueApi(8101)]: issue("closed", "completed"),
      [issueApi(8102)]: issue("open", null),
    });
    const plan = `## Step 1: Work\n\n- [ ] [Work](${link(8100)})`;

    const { facts, entries } = await readFacts(plan, fetch);

    expect({
      facts: entries,
      state: readPlan(plan, facts).steps[0]?.state,
      calls,
    }).toEqual({
      facts: [
        [link(8100), { state: "open", blockedBy: [link(8101), link(8102)] }],
        [link(8101), { state: "completed", blockedBy: [] }],
        [link(8102), { state: "open", blockedBy: [] }],
      ],
      state: "blocked",
      calls: [
        issueApi(8100),
        blockedByApi(8100),
        page2,
        issueApi(8101),
        issueApi(8102),
      ],
    });
  });
});

describe("ticketFactsOf stops the blocked-by answer at a missing next link", () => {
  it("stops after page 1 when the Link header has no next link", async () => {
    const { fetch, calls } = fixture({
      [issueApi(8200)]: issue("open", null),
      [blockedByApi(8200)]: {
        status: 200,
        body: [{ number: 8201 }],
        headers: { link: `<${blockedByApi(8200)}?page=1>; rel="prev"` },
      },
      [issueApi(8201)]: issue("open", null),
    });

    const { entries, warnings } = await readFacts(
      `- [ ] [One](${link(8200)})`,
      fetch,
    );

    expect({
      facts: entries,
      calls,
      warnings,
    }).toEqual({
      facts: [
        [link(8200), { state: "open", blockedBy: [link(8201)] }],
        [link(8201), { state: "open", blockedBy: [] }],
      ],
      calls: [issueApi(8200), blockedByApi(8200), issueApi(8201)],
      warnings: [],
    });
  });
});

describe("ticketFactsOf stops when the next link leaves api.github.com", () => {
  it("sends no request to the other host and warns that the blockers are unknown", async () => {
    const otherHost = "https://other.example.test/blocked-by?page=2";
    const { fetch, calls } = fixture({
      [issueApi(8400)]: issue("open", null),
      [blockedByApi(8400)]: nextPage(otherHost, [{ number: 8401 }]),
      [issueApi(8401)]: issue("open", null),
    });
    const plan = `## Step 1: Work\n\n- [ ] [Work](${link(8400)})`;

    const { facts, entries, warnings } = await readFacts(plan, fetch);

    expect({
      facts: entries,
      state: readPlan(plan, facts).steps[0]?.state,
      calls,
      warnings,
    }).toEqual({
      facts: [[link(8400), { state: "open", blockedBy: null }]],
      state: "blocked",
      calls: [issueApi(8400), blockedByApi(8400)],
      warnings: [
        blockersFailure(
          8400,
          "the next page link does not start with https://api.github.com/",
        ),
      ],
    });
  });
});

describe("ticketFactsOf stops the blocked-by answer at the page limit", () => {
  it("stops at the page limit when a server keeps naming a next link", async () => {
    const pageUrl = (page: number) => `${blockedByApi(8300)}?page=${page}`;
    const routes: Record<string, Route> = {
      [issueApi(8300)]: issue("open", null),
      [blockedByApi(8300)]: nextPage(pageUrl(2), []),
    };
    for (let page = 2; page <= 5; page += 1) {
      routes[pageUrl(page)] = nextPage(pageUrl(page + 1), []);
    }
    routes[pageUrl(6)] = { status: 200, body: [] };
    const { fetch, calls } = fixture(routes);

    const { entries, warnings } = await readFacts(
      `- [ ] [One](${link(8300)})`,
      fetch,
    );

    expect({
      facts: entries,
      calls,
      warnings,
    }).toEqual({
      facts: [[link(8300), { state: "open", blockedBy: null }]],
      calls: [
        issueApi(8300),
        blockedByApi(8300),
        pageUrl(2),
        pageUrl(3),
        pageUrl(4),
        pageUrl(5),
      ],
      warnings: [
        blockersFailure(
          8300,
          "GitHub listed more than 5 pages of blocked-by links, the most one read follows (BLOCKED_BY_PAGE_LIMIT in tools/harness/src/cockpit/plan-tickets.ts)",
        ),
      ],
    });
  });
});
