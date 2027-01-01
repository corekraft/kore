import { afterEach, describe, expect, it, vi } from "vitest";
import type { Fetch } from "./ingest.js";
import { readPlan } from "./plan-reader.js";
import { requestBatch } from "./plan-tickets-graphql.js";
import { ticketFactsOf } from "./plan-tickets.js";

const TOKEN = "read-token-for-test";
const GRAPHQL_URL = "https://api.github.com/graphql";

const link = (issue: number) =>
  `https://github.com/corekraft/kore/issues/${issue}`;

const timeLimitNotice = (count: number, fix: string) =>
  count === 1
    ? `Could not read 1 plan ticket from GitHub within the 10 s request limit or the 60 s read limit. The plan uses the tick box of that ticket instead. ${fix}\n`
    : `Could not read ${count} plan tickets from GitHub within the 10 s request limit or the 60 s read limit. The plan uses the tick box of each of those tickets instead. ${fix}\n`;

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

describe("ticketFactsOf ends each request after 10 seconds", () => {
  it("uses the tick box and sends one counted notice without retrying", async () => {

    vi.useFakeTimers();

    const calls: string[] = [];
    const fetch: Fetch = (input, init) => {
      calls.push(input.toString());
      return neverUntilAborted(init);
    };

    const plan = [
      "## Step 1: Tick",
      "",
      `- [x] [Maybe done](${link(9001)})`,
      "",
      "## Step 2: Open",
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
      calls,
    }).toEqual({

      facts: [],
      steps: [
        { state: "done", reason: null },
        { state: "later", reason: null },
      ],
      warnings: [

        timeLimitNotice(
          2,
          "Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.",
        ),
      ],
      calls: [GRAPHQL_URL],
    });
  });
});

describe("ticketFactsOf ends one request after 10 seconds", () => {
  it("sends one notice for one ticket", async () => {
    vi.useFakeTimers();

    const fetch: Fetch = (_input, init) => neverUntilAborted(init);

    const warnings: string[] = [];
    let resolved = false;

    const pending = ticketFactsOf([`- [ ] [Open](${link(9003)})`], {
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

    expect({
      facts: [...facts.entries()],

      warnings,
    }).toEqual({
      facts: [],
      warnings: [
        timeLimitNotice(
          1,
          "Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.",
        ),
      ],
    });
  });
});

describe("ticketFactsOf ends the whole read after 60 seconds", () => {
  it("starts no request at the limit and counts every unread ticket in one notice", async () => {

    vi.useFakeTimers();

    const numbers = Array.from({ length: 301 }, (_value, index) => index + 1);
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
      warnings: [

        timeLimitNotice(
          301,

          "Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.",
        ),
      ],
      callCount: 6,
      requested: Array.from({ length: 6 }, () => GRAPHQL_URL).sort(),
    });
  });
});

describe("requestBatch leaves no unhandled rejection for a late request error", () => {

  it("gives timedOut true at the limit and no unhandled rejection later", async () => {

    const realSetImmediate = setImmediate;

    vi.useFakeTimers();

    let rejectFetch: (error: unknown) => void = () => undefined;

    const fetch: Fetch = () =>
      new Promise<Response>((_resolve, reject) => {
        rejectFetch = reject;
      });

    const unhandled: unknown[] = [];

    const onUnhandled = (reason: unknown) => unhandled.push(reason);

    process.on("unhandledRejection", onUnhandled);

    try {

      const pending = requestBatch(
        [1],
        { token: undefined, fetch },
        Date.now() + 60_000,
      );

      await vi.advanceTimersByTimeAsync(9_999);

      let settled = false;

      const tracked = pending.then((reply) => {
        settled = true;
        return reply;
      });

      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);

      expect(await tracked).toEqual({
        ok: false,

        reason: "the time limit was " + "reached",

        timedOut: true,

        fix: "Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.",
      });

      rejectFetch(new TypeError("late failure"));

      await Promise.resolve();

      await new Promise((resolve) => realSetImmediate(resolve));

      expect(unhandled).toEqual([]);

    } finally {

      process.off("unhandledRejection", onUnhandled);

    }

  });
});
