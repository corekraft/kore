import { beforeEach, expect, test, vi } from "vitest";
import { errorMessage } from "./probe.js";
import {
  failureAcrossBounds,
  RETRY_CAP,
  retryBudget,
} from "./readiness-poll.js";

vi.mock("./probe.js");

type Attempt = (bound: string) => Promise<void>;

beforeEach(() => {
  vi.mocked(errorMessage).mockImplementation((error) =>
    error instanceof Error ? error.message : String(error),
  );
});

test("the retry cap is six failed retries for the whole run", () => {
  expect(RETRY_CAP).toBe(6);
  expect(retryBudget()).toEqual({ failedRetries: 0 });
});

test("a retry that passes costs nothing, so the next component still gets its retry", async () => {
  const budget = retryBudget();
  const timedOut = new Error("error: timed out waiting for the condition");
  const first = vi
    .fn<Attempt>()
    .mockRejectedValueOnce(timedOut)
    .mockResolvedValueOnce(undefined);
  const second = vi
    .fn<Attempt>()
    .mockRejectedValueOnce(timedOut)
    .mockResolvedValueOnce(undefined);

  expect(await failureAcrossBounds(["3s", "15s"], first, budget)).toBe(
    undefined,
  );
  expect(await failureAcrossBounds(["3s", "15s"], second, budget)).toBe(
    undefined,
  );

  expect(budget.failedRetries).toBe(0);
  expect(second.mock.calls).toEqual([["3s"], ["15s"]]);
});

test("a run one failed retry short of the cap still gives a later timed-out component its retry", async () => {
  const budget = { failedRetries: RETRY_CAP - 1 };
  const attempt = vi
    .fn<Attempt>()
    .mockRejectedValue(new Error("error: timed out waiting for the condition"));

  await failureAcrossBounds(["3s", "15s"], attempt, budget);

  expect(attempt.mock.calls).toEqual([["3s"], ["15s"]]);
  expect(budget.failedRetries).toBe(RETRY_CAP);
});
