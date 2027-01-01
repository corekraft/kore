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

describe("ticketFactsOf uses GraphQL", () => {
  it("sends aliases, token and variables", async () => {
    const { fetch, calls } = graphqlFixture(() => ({
      issues: {
        7001: { node: openNode() },

        7002: { node: openNode() },
        7003: { node: openNode() },
      },
    }));
    const plan = planOf([7001, 7002, 7003]);

    await ticketFactsOf([plan], {
      token: TOKEN,
      fetch,
      warn: () => undefined,
    });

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

describe("ticketFactsOf reads blocker facts", () => {
  it("takes the blocker URL from the answer", async () => {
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

describe("ticketFactsOf reads a missing ticket", () => {
  it("gets the box and one notice", async () => {
    const warnings: string[] = [];

    const { fetch } = graphqlFixture(() => ({
      issues: {
        7201: {
          error: "Could not resolve to an Issue with the number of 7201.",
        },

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

          "Check that the link in the plan names an issue that exists, and that GITHUB_TOKEN can read it, then run the command again.",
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

  it("warns and omits a ticket when the answer has no state", async () => {
    const warnings: string[] = [];
    const { fetch } = graphqlFixture(() => ({
      issues: { 7204: { node: issueNode("", null) } },
    }));

    const facts = await ticketFactsOf([`- [ ] [Open](${link(7204)})`], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    expect({ facts: [...facts.entries()], warnings }).toEqual({
      facts: [],
      warnings: [
        issueFailure(7204, "the answer has no state", "GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help."),
      ],
    });
  });
});

describe("ticketFactsOf keeps the token on GitHub", () => {
  it("sends no header without a token", async () => {
    const { fetch, calls } = graphqlFixture(() => ({
      issues: { 7501: { node: openNode() } },
    }));

    const plan = [`- [ ] [One](${link(7501)})`, `- [ ] [Again](${link(7501)})`];

    const facts = await ticketFactsOf(plan, {
      token: undefined,
      fetch,
      warn: () => undefined,
    });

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

describe("ticketFactsOf advises when the answer has no repository", () => {

  const warningsOf = async (body: unknown, issue: number) => {

    const warnings: string[] = [];

    const fetch: Fetch = async () =>
      new Response(JSON.stringify(body), { status: 200 });

    await ticketFactsOf([`- [ ] [Open](${link(issue)})`], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    return warnings;
  };

  it("advises wait and retry on an error message", async () => {

    const warnings = await warningsOf(
      {
        errors: [
          { message: "API rate limit already exceeded for site ID installation." },
        ],
      },
      9306,
    );

    expect(warnings).toEqual([
      `Could not read the ticket ${link(9306)} from GitHub (API rate limit already exceeded for site ID installation.). The plan uses the tick box of that ticket instead. Read the message of GitHub above. If it names a rate limit, wait until the limit resets, at most one hour. If not, check that GITHUB_TOKEN can read this repository. Then run the command again.\n`,
    ]);
  });

  it("keeps the unknown answer fix for an empty data object", async () => {

    const warnings = await warningsOf({ data: {} }, 9307);

    expect(warnings).toEqual([
      `Could not read the ticket ${link(9307)} from GitHub (the answer has no repository). The plan uses the tick box of that ticket instead. GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.\n`,
    ]);
  });
});
