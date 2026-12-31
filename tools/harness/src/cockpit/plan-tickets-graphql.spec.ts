import { afterEach, describe, expect, it, vi } from "vitest";
import type { Fetch } from "./ingest.js";

import {
  aliasFailureReason,
  blockersOf,
  requestBatch,
  stateOf,
} from "./plan-tickets-graphql.js";

const BLOCKED_BY_REASON =
  "GitHub listed more than 50 blocked-by links, the most one read returns (BLOCKED_BY_LIMIT in tools/harness/src/cockpit/plan-tickets-graphql.ts)";

const CLOSED_REASON =
  "a blocked-by entry cannot " +
  "be " +
  "read because the closed answer has no state reason";

const CLOSED_FIELDS = { state: "CLOSED", stateReason: null };

const LINK = "https://github.com/corekraft/kore/issues/1";

const ALIAS_ERRORS = [
  { path: ["repository", "issue0"], message: "issue0 failed" },
  { path: ["repository", "issue1"], message: "issue1 failed" },
];

const OTHER_ALIAS_ERRORS = [
  { path: ["repository", "issue1"], message: "issue1 failed" },
];

afterEach(() => {
  vi.useRealTimers();
});

describe("stateOf reads the state of an issue", () => {
  it("reads an open issue as open", () => {
    expect(stateOf({ state: "OPEN", stateReason: null })).toEqual({
      ok: true,
      state: "open",
    });
  });

  it("reads a completed issue as completed", () => {
    expect(stateOf({ state: "CLOSED", stateReason: "COMPLETED" })).toEqual({
      ok: true,
      state: "completed",
    });
  });

  it("reads a not planned issue as not planned", () => {
    expect(stateOf({ state: "CLOSED", stateReason: "NOT_PLANNED" })).toEqual({
      ok: true,
      state: "not_planned",
    });
  });

  it("reads a duplicate issue as not planned", () => {
    expect(stateOf({ state: "CLOSED", stateReason: "DUPLICATE" })).toEqual({
      ok: true,
      state: "not_planned",
    });
  });

  it("reports a closed issue with no reason", () => {
    expect(stateOf(CLOSED_FIELDS)).toEqual({
      ok: false,
      reason: "the closed answer has no state reason",
      timedOut: false,

      fix: "GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.",
    });
  });
});

describe("blockersOf reads the blocked-by links of an issue", () => {
  it("reports a blocked-by list that has a next page", () => {
    const fields = {
      blockedBy: {
        pageInfo: { hasNextPage: true },
        nodes: [],
      },
    };

    expect(blockersOf(fields)).toEqual({
      ok: false,
      reason: BLOCKED_BY_REASON,
      timedOut: false,
      fix: "Remove blocked-by links that are not needed, or raise BLOCKED_BY_LIMIT in tools/harness/src/cockpit/plan-tickets-graphql.ts, then run the command again.",
    });
  });

  it("reports an answer that has no blocked-by links", () => {
    expect(blockersOf({})).toEqual({
      ok: false,
      reason: "the answer has no blocked-by links",
      timedOut: false,

      fix: "GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.",
    });
  });

  it("reports an answer whose blocked-by nodes are not a list", () => {
    const fields = {
      blockedBy: {
        pageInfo: { hasNextPage: false },
        nodes: "none",
      },
    };

    expect(blockersOf(fields)).toEqual({
      ok: false,
      reason: "the answer is not a list",
      timedOut: false,
      fix: "GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.",
    });
  });

  it("reports a blocked-by entry that has no url", () => {
    const fields = {
      blockedBy: {
        pageInfo: { hasNextPage: false },
        nodes: [{ state: "OPEN", stateReason: null }],
      },
    };

    expect(blockersOf(fields)).toEqual({
      ok: false,
      reason: "a blocked-by entry has no url",
      timedOut: false,
      fix: "GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.",
    });
  });

  it("reports a closed blocker with no reason as unknown", () => {
    const fields = {
      blockedBy: {
        pageInfo: { hasNextPage: false },
        nodes: [{ url: LINK, state: "CLOSED", stateReason: null }],
      },
    };

    expect(blockersOf(fields)).toEqual({
      ok: false,
      reason: CLOSED_REASON,
      timedOut: false,
      fix: "GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.",
    });
  });
});

describe("aliasFailureReason picks one alias error", () => {
  it("uses the error of this alias", () => {
    expect(aliasFailureReason(ALIAS_ERRORS, "issue0")).toBe("issue0 failed");
  });

  it("uses an error of another alias when this alias has no error", () => {
    expect(aliasFailureReason(OTHER_ALIAS_ERRORS, "issue0")).toBe(
      "issue1 failed",
    );
  });
});

describe("requestBatch reads a batch of issues from GitHub", () => {
  it("reports status 403 from GitHub", async () => {
    vi.useFakeTimers();
    const fetch: Fetch = async () => new Response("{}", { status: 403 });

    const reply = await requestBatch(
      [1],
      { token: undefined, fetch },
      Date.now() + 60_000,
    );

    expect(reply).toEqual({
      ok: false,
      reason: "status 403",
      timedOut: false,

      fix: "Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.",
    });
  });

  it("reports an answer that is not an object", async () => {
    vi.useFakeTimers();
    const fetch: Fetch = async () => new Response("[]", { status: 200 });

    const reply = await requestBatch(
      [1],
      { token: undefined, fetch },
      Date.now() + 60_000,
    );

    expect(reply).toEqual({
      ok: false,
      reason: "the answer is not an object",
      timedOut: false,
      fix: "GitHub answered in a form that this tool does not know. Report it to the harness owner with this notice. A new run does not help.",
    });
  });

  it("reports a request that reaches the time limit", async () => {
    vi.useFakeTimers();

    let aborted = false;

    const fetch: Fetch = (_input, init) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;

          reject(new DOMException("aborted", "AbortError"));
        });
      });
    };

    const pending = requestBatch(
      [1],
      { token: undefined, fetch },
      Date.now() + 60_000,
    );

    let settled = false;

    const tracked = pending.then((reply) => {
      settled = true;

      return reply;
    });

    await vi.advanceTimersByTimeAsync(9_999);

    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);

    expect(await tracked).toEqual({
      ok: false,
      reason: "the time limit was " + "reached",
      timedOut: true,

      fix: "Check that GITHUB_TOKEN can read issues, and that the network is up, then run the command again.",
    });

    expect(aborted).toBe(true);
  });
});
