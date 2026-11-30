import { beforeEach, describe, expect, it, vi } from "vitest";
import { runFullSuites } from "./queue-merge-full.js";
import {
  FULL_GREEN,
  HEAD,
  OTHER,
  dispatches,
  listed,
  setup,
  viewed,
} from "./queue-merge-full-support.js";

// The reuse step of `queue merge`'s full suites (#2238): a run already made for the planned head is
// waited on or landed from, not dispatched again. As queue-merge-full.spec.ts, this spec replaces
// queue-gh with scripted fakes (ADR 0098) and asserts only what the step does with each answer.
vi.mock("./queue-gh.js", () => ({ gh: vi.fn(), listRows: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
});

describe("queue merge, a landing reuses the full run already made for its head", () => {
  it("waits on an in-progress run for the head instead of dispatching another", async () => {
    const { scope, sleep } = setup({
      lists: [[listed(41, HEAD)]],
      views: [
        viewed(HEAD, [], "in_progress"),
        viewed(HEAD, [], "in_progress"),
        viewed(HEAD, FULL_GREEN),
      ],
    });
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches()).toEqual([]);
    expect(sleep).toHaveBeenCalled();
  });

  it("lands on a green run for the head without dispatching another", async () => {
    const { scope, sleep } = setup({
      lists: [[listed(41, HEAD)]],
      views: [viewed(HEAD, FULL_GREEN)],
    });
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches()).toEqual([]);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("dispatches a fresh run when the only run for the head is red", async () => {
    const { scope } = setup({
      lists: [[listed(41, HEAD)], [listed(41, HEAD), listed(42, HEAD)]],
      views: [
        viewed(HEAD, [{ name: "full", conclusion: "failure" }]),
        viewed(HEAD, FULL_GREEN),
      ],
    });
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches()).toHaveLength(1);
  });

  it("does not reuse a run for another head", async () => {
    const { scope } = setup({
      lists: [[listed(43, OTHER)], [listed(43, OTHER), listed(42, HEAD)]],
      views: [viewed(HEAD, FULL_GREEN)],
    });
    expect(await runFullSuites(scope, 7, HEAD)).toEqual({ ok: true });
    expect(dispatches()).toHaveLength(1);
  });
});
