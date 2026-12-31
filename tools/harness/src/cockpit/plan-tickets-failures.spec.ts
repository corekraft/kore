import { describe, expect, it } from "vitest";
import type { Fetch } from "./ingest.js";
import { readPlan } from "./plan-reader.js";
import { ticketFactsOf } from "./plan-tickets.js";

const TOKEN = "read-token-for-test";
const GRAPHQL_URL = "https://api.github.com/graphql";

const link = (issue: number) =>
  `https://github.com/corekraft/kore/issues/${issue}`;

const issueFailure = (issue: number, reason: string) =>
  `Could not read issue #${issue} from GitHub (${reason}). The plan uses the tick box of that ticket instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;

const requestFailure = (count: number, reason: string) =>
  `Could not read ${count} plan ticket${count === 1 ? "" : "s"} from GitHub (${reason}). The plan uses the tick box of each of those tickets instead. Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.\n`;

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

describe("ticketFactsOf falls back to the tick box for every ticket on one refused read", () => {
  it("gets the tick box for all tickets with ONE notice when the GraphQL read gets status 403", async () => {
    const warnings: string[] = [];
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
      warnings: [requestFailure(numbers.length, "status 403")],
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
        ),
        issueFailure(9202, "the answer has no state"),
      ],
    });
  });
});

describe("ticketFactsOf retries nothing and caches nothing", () => {
  it("makes one request for a failed read and does not retry", async () => {
    const warnings: string[] = [];
    const { fetch, calls } = fixture(() => ({ status: 500 }));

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
      calls: [GRAPHQL_URL],
      warnings: [issueFailure(9201, "status 500")],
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
