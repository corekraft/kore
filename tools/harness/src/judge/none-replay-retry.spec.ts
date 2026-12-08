import { describe, expect, it, vi } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import { READ_WAITS_MS, retryingRunner } from "./none-replay-retry.js";

const OK: RunResult = { code: 0, stdout: "answer", stderr: "" };

function failure(stderr: string): RunResult {
  return { code: 1, stdout: "", stderr };
}

function readsOf(...answers: RunResult[]) {
  const run = vi.fn<Runner["run"]>();
  for (const answer of answers) {
    run.mockResolvedValueOnce(answer);
  }
  return { run, inner: { run } satisfies Runner };
}

function sleeps() {
  return vi.fn(async (_ms: number): Promise<void> => undefined);
}

describe("retryingRunner tries a GitHub read again after a server error", () => {
  it.each([500, 502, 503, 504])(
    "tries the read again after HTTP %i and returns the answer of the new try",
    async (status) => {
      const { run, inner } = readsOf(
        failure(`HTTP ${status}: this diff is temporarily unavailable`),
        OK,
      );
      const sleep = sleeps();
      const answer = await retryingRunner(inner, sleep).run("gh", [
        "pr",
        "list",
      ]);
      expect(answer).toEqual(OK);
      expect(run).toHaveBeenCalledTimes(2);
      expect(sleep).toHaveBeenCalledTimes(1);
    },
  );

  it("passes the command, its arguments and its options to every try", async () => {
    const { run, inner } = readsOf(failure("HTTP 503"), OK);
    const options = { cwd: "/repo" };
    await retryingRunner(inner, sleeps()).run(
      "gh",
      ["pr", "diff", "7"],
      options,
    );
    expect(run).toHaveBeenNthCalledWith(1, "gh", ["pr", "diff", "7"], options);
    expect(run).toHaveBeenNthCalledWith(2, "gh", ["pr", "diff", "7"], options);
  });
});

describe("retryingRunner waits longer before each new try, up to a fixed count", () => {
  it("waits longer before each new try", async () => {
    const { inner } = readsOf(
      failure("HTTP 500"),
      failure("HTTP 500"),
      failure("HTTP 500"),
      OK,
    );
    const sleep = sleeps();
    await retryingRunner(inner, sleep).run("gh", ["api", "repos/x"]);
    const waits = sleep.mock.calls.map(([ms]) => ms);
    expect(waits).toEqual([...READ_WAITS_MS]);
    expect(waits).toEqual([...waits].sort((a, b) => a - b));
    expect(new Set(waits).size).toBe(waits.length);
  });

  it("stops after the fixed maximum count and returns the last failure", async () => {
    const last = failure("HTTP 504: gateway timeout");
    const run = vi.fn<Runner["run"]>().mockResolvedValue(last);
    const sleep = sleeps();
    const answer = await retryingRunner({ run }, sleep).run("gh", [
      "pr",
      "view",
      "7",
    ]);
    expect(answer).toEqual(last);
    expect(run).toHaveBeenCalledTimes(READ_WAITS_MS.length + 1);
    expect(sleep).toHaveBeenCalledTimes(READ_WAITS_MS.length);
  });
});

describe("retryingRunner does not try again after a client error or a read that worked", () => {
  it.each([403, 404, 406, 422])(
    "does not try again after HTTP %i",
    async (status) => {
      const { run, inner } = readsOf(failure(`HTTP ${status}: Not Found`), OK);
      const sleep = sleeps();
      const answer = await retryingRunner(inner, sleep).run("gh", [
        "pr",
        "view",
        "9",
      ]);
      expect(answer.code).toBe(1);
      expect(run).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    },
  );

  it("does not try again a read that succeeds", async () => {
    const { run, inner } = readsOf(OK, OK);
    const sleep = sleeps();
    await retryingRunner(inner, sleep).run("gh", ["pr", "list"]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("does not try again a server error from a command other than gh", async () => {
    const { run, inner } = readsOf(failure("HTTP 500"), OK);
    const sleep = sleeps();
    await retryingRunner(inner, sleep).run("node", ["--version"]);
    expect(run).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
