import { describe, expect, it } from "vitest";

import {
  BLOCKED_BY_LIMIT_REASON,
  blockerNode,
  blockersFailure,
  graphqlFixture,
  link,
  numbersOf,
  openNode,
  planOf,
  TOKEN,
} from "./plan-tickets-graphql-support.js";
import { readPlan } from "./plan-reader.js";
import { ticketFactsOf } from "./plan-tickets.js";

describe("ticketFactsOf reads 101 tickets in at most 3 GraphQL requests", () => {

  it("batches 101 tickets into 3 requests of at most 50 aliases", async () => {

    const numbers = Array.from({ length: 101 }, (_value, index) => index + 1);
    const { fetch, calls } = graphqlFixture((batch) => ({
      issues: Object.fromEntries(
        batch.map((number) => [number, { node: openNode() }]),
      ),
    }));

    const facts = await ticketFactsOf([planOf(numbers)], {
      token: TOKEN,
      fetch,
      warn: () => undefined,
    });

    expect({
      requestCount: calls.length,
      batchSizes: calls.map((call) => numbersOf(call.query).length),
      factCount: facts.size,
    }).toEqual({
      requestCount: 3,
      batchSizes: [50, 50, 1],
      factCount: 101,
    });
  });

  it("reads 51 tickets in 2 requests", async () => {

    const numbers = Array.from({ length: 51 }, (_value, index) => index + 1);
    const { fetch, calls } = graphqlFixture((batch) => ({
      issues: Object.fromEntries(
        batch.map((number) => [number, { node: openNode() }]),
      ),
    }));

    await ticketFactsOf([planOf(numbers)], {
      token: TOKEN,
      fetch,
      warn: () => undefined,
    });

    expect(calls.map((call) => numbersOf(call.query).length)).toEqual([50, 1]);
  });
});

describe("ticketFactsOf treats a blocked-by list with a next page as unknown blockers", () => {

  it("keeps the ticket state, marks its step blocked and gives one notice", async () => {

    const warnings: string[] = [];
    const { fetch } = graphqlFixture(() => ({
      issues: {
        7401: {
          node: openNode([blockerNode(link(7402))], true),
        },
      },
    }));

    const plan = `## Step 1: Work\n\n- [ ] [Work](${link(7401)})`;

    const facts = await ticketFactsOf([plan], {
      token: TOKEN,
      fetch,
      warn: (line) => warnings.push(line),
    });

    expect({
      facts: [...facts.entries()],
      step: readPlan(plan, facts).steps[0],
      warnings,
    }).toEqual({

      facts: [[link(7401), { state: "open", blockedBy: null }]],
      step: {
        title: "Work",
        state: "blocked",
        link: link(7401),
        proofLink: null,
        reason: "blocked-by links unknown",
      },
      warnings: [

        blockersFailure(
          7401,

          BLOCKED_BY_LIMIT_REASON,

          "Remove blocked-by links that are not needed, or raise BLOCKED_BY_LIMIT in tools/harness/src/cockpit/plan-tickets-graphql.ts, then run the command again.",
        ),
      ],
    });
  });
});
