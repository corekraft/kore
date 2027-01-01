import { describe, expect, it } from "vitest";
import type { Fetch } from "./ingest.js";
import { readPlan } from "./plan-reader.js";
import { ticketFactsOf } from "./plan-tickets.js";

const TOKEN = "read-token-for-test";
const GRAPHQL_URL = "https://api.github.com/graphql";

const link = (issue: number) =>
  `https://github.com/corekraft/kore/issues/${issue}`;

const issueFailure = (issue: number, reason: string, fix: string) =>
  `Could not read the ticket ${link(issue)} from GitHub (${reason}). The plan uses the tick box of that ticket instead. ${fix}\n`;

const requestFailure = (count: number, reason: string, fix: string) =>
  `Could not read ${count} plan ticket${count === 1 ? "" : "s"} from GitHub (${reason}). The plan uses the tick box of each of those tickets instead. ${fix}\n`;

const issueNode = (state: string, stateReason: string | null) => ({
  state,
  stateReason,
  blockedBy: {
    totalCount: 0,
    pageInfo: { hasNextPage: false },
    nodes: [],
  },
});

const openNode = () => issueNode("OPEN", null);

function numbersOf(query: string): number[] {
  return [...query.matchAll(/issue\d+: issue\(number: (\d+)\)/gu)].map(
    (match) => Number(match[1]),
  );
}

function fixture(
  answerFor: (numbers: number[]) => {
    status?: number;
    issues?: Record<number, { node?: unknown; error?: string } | null>;
  },
) {

  const calls: string[] = [];

  const fetch: Fetch = async (input, init) => {
    const url = input.toString();
    calls.push(url);

    const raw = typeof init?.body === "string" ? init.body : "{}";
    const query = (JSON.parse(raw) as { query?: string }).query ?? "";
    const numbers = numbersOf(query);
    const answer = answerFor(numbers);

    if (answer.status !== undefined && answer.status !== 200) {
      return new Response(JSON.stringify({ message: "refused" }), {
        status: answer.status,
      });
    }

    const repository: Record<string, unknown> = {};
    const errors: unknown[] = [];

    numbers.forEach((number, index) => {
      const alias = `issue${index}`;
      const entry = answer.issues?.[number] ?? { node: openNode() };

      if (entry === null || entry.error !== undefined || entry.node === undefined) {
        repository[alias] = null;
        errors.push({
          type: "NOT_FOUND",
          path: ["repository", alias],
          message:
            entry?.error ??
            `Could not resolve to an Issue with the number of ${number}.`,
        });
      } else {
        repository[alias] = entry.node;
      }
    });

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

async function readOf(fetch: Fetch, plan: string) {
  const warnings: string[] = [];
  const facts = await ticketFactsOf([plan], {
    token: TOKEN,
    fetch,
    warn: (line) => warnings.push(line),
  });
  return { facts: [...facts.entries()], warnings };
}

const planOfOne = (number: number) => `- [ ] [Open](${link(number)})`;

describe("ticketFactsOf falls back to the tick box for every ticket on one refused read", () => {

  it("gets the tick box for all tickets with ONE notice when the GraphQL read gets status 403", async () => {

    const numbers = [9101, 9102, 9103];
    const { fetch, calls } = fixture(() => ({ status: 403 }));

    const plan = [
      "## Step 1: Ticked",
      "",
      `- [x] [Ticked](${link(9101)})`,
      "",
      "## Step 2: Open",
      "",
      `- [ ] [Open](${link(9102)})`,
      "",
      "## Step 3: Also open",
      "",
      `- [ ] [Also open](${link(9103)})`,
      "",
    ].join("\n");

    const warnings: string[] = [];
    const facts = await ticketFactsOf([plan], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    expect({
      facts: [...facts.entries()],
      warnings,
      calls,
      steps: readPlan(plan, facts).steps.map((step) => step.state),
    }).toEqual({

      facts: [],
      warnings: [

        requestFailure(
          numbers.length,

          "status 403",

          "Read the answer of GitHub: the token is missing, has expired or has no right to read issues, or a rate limit holds it. Check GITHUB_TOKEN, or wait at most one hour, then run the command again.",
        ),
      ],
      calls: [GRAPHQL_URL],
      steps: ["done", "later", "later"],
    });
  });
});

describe("ticketFactsOf reads the remaining answers when one ticket is missing", () => {

  it("keeps the other ticket state and warns for the missing ticket in plan order", async () => {

    const warnings: string[] = [];

    const { fetch } = fixture(() => ({
      issues: {
        9201: { error: "Could not resolve to an Issue with the number of 9201." },
        9202: { node: issueNode("", null) },
        9203: { node: openNode() },
      },
    }));

    const plan = [9201, 9202, 9203]
      .map((number) => `- [ ] [Issue ${number}](${link(number)})`)
      .join("\n");

    const facts = await ticketFactsOf([plan], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    expect({ facts: [...facts.entries()], warnings }).toEqual({
      facts: [[link(9203), { state: "open", blockedBy: [] }]],
      warnings: [

        issueFailure(
          9201,

          "Could not resolve to an Issue with the number of 9201.",

          "Check that the link in the plan names an issue that exists, and that GITHUB_TOKEN can read it, then run the command again.",
        ),

        issueFailure(
          9202,

          "the answer has no state",

          "GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.",
        ),
      ],
    });
  });
});

describe("ticketFactsOf retries nothing and caches nothing", () => {

  it("makes one request for a failed read and does not retry", async () => {

    const warnings: string[] = [];
    const { fetch, calls } = fixture(() => ({ status: 500 }));

    const facts = await ticketFactsOf([planOfOne(9201)], {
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
      calls: [GRAPHQL_URL],
      warnings: [

        issueFailure(
          9201,
          "status 500",
          "GitHub failed. Nothing is wrong here. Run the command again in some minutes.",
        ),
      ],
    });
  });

  it("reads the same issue again on a second call", async () => {

    const { fetch, calls } = fixture(() => ({
      issues: { 9202: { node: openNode() } },
    }));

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
      calls: [GRAPHQL_URL, GRAPHQL_URL],
      warnings: [],
    });
  });
});

describe("ticketFactsOf advises the network and missing issue fixes", () => {

  it("advises the GitHub failed fix when GitHub returns status 500", async () => {

    const { fetch } = fixture(() => ({ status: 500 }));

    expect(await readOf(fetch, planOfOne(9301))).toEqual({
      facts: [],
      warnings: [
        `Could not read the ticket ${link(9301)} from GitHub (status 500). The plan uses the tick box of that ticket instead. GitHub failed. Nothing is wrong here. Run the command again in some minutes.\n`,
      ],
    });
  });

  it("advises the missing issue fix when GitHub finds no issue for the number", async () => {

    const { fetch } = fixture(() => ({
      issues: {
        9302: { error: "Could not resolve to an Issue with the number of 9302." },
      },
    }));

    expect(await readOf(fetch, planOfOne(9302))).toEqual({
      facts: [],
      warnings: [
        `Could not read the ticket ${link(9302)} from GitHub (Could not resolve to an Issue with the number of 9302.). The plan uses the tick box of that ticket instead. Check that the link in the plan names an issue that exists, and that GITHUB_TOKEN can read it, then run the command again.\n`,
      ],
    });
  });

  it("gives the missing issue fix when the alias is empty", async () => {

    const fetch: Fetch = async () =>
      new Response(JSON.stringify({ data: { repository: {} } }), {
        status: 200,
      });

    expect(await readOf(fetch, planOfOne(9305))).toEqual({
      facts: [],
      warnings: [
        `Could not read the ticket ${link(9305)} from GitHub (the answer has no issue). The plan uses the tick box of that ticket instead. Check that the link in the plan names an issue that exists, and that GITHUB_TOKEN can read it, then run the command again.\n`,
      ],
    });
  });
});

describe("ticketFactsOf advises the blocked-by limit and unknown answer fixes", () => {

  it("advises the blocked-by limit fix when GitHub lists more than 50 blocked-by links", async () => {

    const { fetch } = fixture(() => ({
      issues: {
        9303: {
          node: {
            state: "OPEN",
            stateReason: null,
            blockedBy: {
              totalCount: 1,
              pageInfo: { hasNextPage: true },
              nodes: [],
            },
          },
        },
      },
    }));

    expect(await readOf(fetch, planOfOne(9303))).toEqual({
      facts: [[link(9303), { state: "open", blockedBy: null }]],
      warnings: [
        `Could not read the blocked-by links of the ticket ${link(9303)} from GitHub (GitHub listed more than 50 blocked-by links, the most one read returns (BLOCKED_BY_LIMIT in tools/harness/src/cockpit/plan-tickets-graphql.ts)). The ticket keeps its state, and the plan treats its blocked-by links as unknown. Remove blocked-by links that are not needed, or raise BLOCKED_BY_LIMIT in tools/harness/src/cockpit/plan-tickets-graphql.ts, then run the command again.\n`,
      ],
    });
  });

  it("says the issue answer is not an object when the alias holds a string", async () => {
    const { fetch } = fixture(() => ({ issues: { 9401: { node: "text" } } }));

    expect(await readOf(fetch, planOfOne(9401))).toEqual({
      facts: [],
      warnings: [
        `Could not read the ticket ${link(9401)} from GitHub (the answer is not an object). The plan uses the tick box of that ticket instead. GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.\n`,
      ],
    });
  });

  it("advises the unknown answer fix when the answer has no state", async () => {

    const { fetch } = fixture(() => ({
      issues: { 9304: { node: issueNode("", null) } },
    }));

    expect(await readOf(fetch, planOfOne(9304))).toEqual({
      facts: [],
      warnings: [
        `Could not read the ticket ${link(9304)} from GitHub (the answer has no state). The plan uses the tick box of that ticket instead. GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.\n`,
      ],
    });
  });
});
