import { describe, expect, it, vi } from "vitest";
import type { Fetch } from "./ingest.js";
import {
  blockerNode,
  closedNode,
  GRAPHQL_URL,
  graphqlFixture,
  issueFailure,
  issueNode,
  link,
  openNode,
  planOf,
  TOKEN,
} from "./plan-tickets-graphql-support.js";
import { readPlan } from "./plan-reader.js";
import { ticketFactsOf } from "./plan-tickets.js";

describe("ticketFactsOf reads completed, open and not-planned states from GitHub", () => {
  it("sends one GraphQL query with aliases, the token as bearer token and the repository variables", async () => {
    const { fetch, calls } = graphqlFixture(() => ({
      issues: {
        7001: { node: closedNode("COMPLETED") },
        7002: { node: openNode() },
        7003: { node: closedNode("NOT_PLANNED") },
      },
    }));
    const plan = planOf([7001, 7002, 7003]);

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
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: GRAPHQL_URL,
      headers: {
        authorization: `Bearer ${TOKEN}`,
        accept: "application/vnd.github+json",
      },
      variables: { owner: "corekraft", name: "kore" },
    });
    expect(calls[0]?.query).toContain("issue0: issue(number: 7001)");
    expect(calls[0]?.query).toContain("issue1: issue(number: 7002)");
    expect(calls[0]?.query).toContain("issue2: issue(number: 7003)");
    expect(calls[0]?.query).toContain(
      "state stateReason blockedBy(first: 50) { totalCount pageInfo { hasNextPage } nodes { url state stateReason } }",
    );
  });
});

describe("ticketFactsOf reads a duplicate closed ticket as not planned", () => {
  it("reads stateReason duplicate as not_planned with no warning", async () => {
    const warnings: string[] = [];
    const { fetch } = graphqlFixture(() => ({
      issues: { 7601: { node: closedNode("DUPLICATE") } },
    }));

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

describe("ticketFactsOf reads the blocker facts from the same answer", () => {
  it("takes the blocker URL from the answer, not from a repository name", async () => {
    const blockerUrl = "https://github.com/corekraft/other/issues/7102";
    const { fetch, calls } = graphqlFixture(() => ({
      issues: {
        7101: {
          node: openNode([blockerNode(blockerUrl, "CLOSED", "COMPLETED")]),
        },
      },
    }));

    const facts = await ticketFactsOf([`- [ ] [One](${link(7101)})`], {
      token: TOKEN,
      fetch,
      warn: () => undefined,
    });

    expect([...facts.entries()]).toEqual([
      [link(7101), { state: "open", blockedBy: [blockerUrl] }],
      [blockerUrl, { state: "completed", blockedBy: [] }],
    ]);
    expect(calls).toHaveLength(1);
  });
});

describe("ticketFactsOf falls back to the tick box for a missing ticket in a batch", () => {
  it("gets the tick box and one notice for the missing ticket while the other tickets count", async () => {
    const warnings: string[] = [];
    const { fetch } = graphqlFixture(() => ({
      issues: {
        7201: { error: "Could not resolve to an Issue with the number of 7201." },
        7202: { node: openNode() },
        7203: { node: closedNode("COMPLETED") },
      },
    }));
    const plan = [
      "## Step 1: Missing",
      "",
      `- [x] [Missing](${link(7201)})`,
      "",
      "## Step 2: Open",
      "",
      `- [ ] [Open](${link(7202)})`,
      "",
      "## Step 3: Done",
      "",
      `- [ ] [Done](${link(7203)})`,
      "",
    ].join("\n");

    const facts = await ticketFactsOf([plan], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    expect({ facts: [...facts.entries()], warnings }).toEqual({
      facts: [
        [link(7202), { state: "open", blockedBy: [] }],
        [link(7203), { state: "completed", blockedBy: [] }],
      ],
      warnings: [
        issueFailure(
          7201,
          "Could not resolve to an Issue with the number of 7201.",
        ),
      ],
    });
    expect(
      readPlan(plan, facts).steps.map((step) => [step.state, step.reason]),
    ).toEqual([
      ["done", null],
      ["later", null],
      ["done", null],
    ]);
  });

  it("warns and omits a ticket when the answer has no state or no state reason", async () => {
    for (const [number, node, reason] of [
      [7204, issueNode("", null), "the answer has no state"],
      [7302, closedNode(null), "the closed answer has no state reason"],
    ] as const) {
      const warnings: string[] = [];
      const { fetch } = graphqlFixture(() => ({
        issues: { [number]: { node } },
      }));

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

describe("ticketFactsOf sends the token only to api.github.com", () => {
  it("sends no authorization header when no token is set and reads a repeated link once", async () => {
    const { fetch, calls } = graphqlFixture(() => ({
      issues: { 7501: { node: openNode() } },
    }));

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
      calls: [{ url: GRAPHQL_URL, authorization: undefined }],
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
