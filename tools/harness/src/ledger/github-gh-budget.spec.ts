import { describe, expect, it, vi } from "vitest";
import { fakeRunner, ok } from "./ledger-support.js";
import {
  BudgetSpent,
  POLL_REQUEST_BUDGET,
  POLL_SHARES,
} from "./github-rate.js";
import { pollBudget } from "./github-gh.js";

vi.mock("./schema.js", () => ({ isTimestamp: vi.fn() }));
// The constants and the BudgetSpent error class stay real; only rateLimited has behaviour.
vi.mock("./github-rate.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./github-rate.js")>()),
  rateLimited: vi.fn(),
}));

describe("pollBudget: every gh call of one poll counted against its share (#2517)", () => {
  const SHARES = { windowed: 2, ready: 3, overturns: 1 };

  /** A budget over a runner that answers every call. */
  function budgeted(shares = SHARES) {
    const runner = fakeRunner();
    runner.run.mockResolvedValue(ok("[]"));
    return { runner, budget: pollBudget(runner, shares) };
  }

  it("runs each call through the wrapped runner, as it was asked", async () => {
    const { runner, budget } = budgeted();

    expect(
      await budget
        .runner("windowed")
        .run("gh", ["issue", "list"], { cwd: "/x" }),
    ).toEqual(ok("[]"));
    expect(runner.run.mock.calls).toEqual([
      ["gh", ["issue", "list"], { cwd: "/x" }],
    ]);
  });

  it("refuses the call past a share with BudgetSpent, and never runs it", async () => {
    const { runner, budget } = budgeted();
    const windowed = budget.runner("windowed");
    await windowed.run("gh", ["a"]);
    await windowed.run("gh", ["b"]);

    await expect(windowed.run("gh", ["c"])).rejects.toEqual(
      new BudgetSpent("windowed", 2),
    );
    expect(runner.run).toHaveBeenCalledTimes(2);
    expect(budget.spent()).toBe(2);
  });

  it("keeps each share apart: a spent share leaves the others whole", async () => {
    const { budget } = budgeted();
    await budget.runner("overturns").run("gh", ["a"]);
    await expect(budget.runner("overturns").run("gh", ["b"])).rejects.toThrow(
      BudgetSpent,
    );

    await budget.runner("ready").run("gh", ["c"]);
    expect(budget.spent()).toBe(2);
  });

  it("does not count the rate_limit call, which GitHub does not charge", async () => {
    const { runner, budget } = budgeted({
      windowed: 0,
      ready: 0,
      overturns: 0,
    });

    await budget.runner("windowed").run("gh", ["api", "rate_limit"]);
    expect(runner.run).toHaveBeenCalledTimes(1);
    expect(budget.spent()).toBe(0);
  });

  it("makes exactly the budget's calls when every pass wants more, by default", async () => {
    const { runner, budget } = budgeted(POLL_SHARES);
    for (const share of ["windowed", "ready", "overturns"] as const) {
      for (let i = 0; i <= POLL_REQUEST_BUDGET; i++) {
        await budget
          .runner(share)
          .run("gh", ["api", "x"])
          .catch((error: unknown) => {
            if (!(error instanceof BudgetSpent)) {
              throw error;
            }
          });
      }
    }

    expect(runner.run).toHaveBeenCalledTimes(POLL_REQUEST_BUDGET);
    expect(budget.spent()).toBe(POLL_REQUEST_BUDGET);
  });
});
