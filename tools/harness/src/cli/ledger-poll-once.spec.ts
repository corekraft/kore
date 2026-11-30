import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BudgetSpent,
  pollBudget,
  pollGithub,
  underReserve,
  writePollStamp,
  type Ledger,
  type PollBudget,
} from "../ledger/index.js";
import { GITHUB_EVENT, LEDGER_PATH, ctx } from "./ledger-command-support.js";
import { pollOnce } from "./ledger-poll-once.js";
import { pollOutcomeSignals } from "./poll-helpers.js";

// The GitHub poll, the outcome signals and the stamp are doubles: their own specs cover them (ADR 0098).
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  pollBudget: vi.fn(),
  pollGithub: vi.fn(),
  underReserve: vi.fn(),
  writePollStamp: vi.fn(),
}));
vi.mock("./poll-helpers.js");

const REPO = "corekraft/kore";
const LEDGER = { path: LEDGER_PATH } as unknown as Ledger;
const RECORDS = { ok: true as const, recorded: 1, events: [GITHUB_EVENT] };
const SIGNALS = { ok: true as const, recorded: 1, events: [GITHUB_EVENT] };
/** The one request budget a poll makes, as the mocked pollBudget hands it out. */
const BUDGET = { runner: vi.fn(), spent: vi.fn() } as unknown as PollBudget;

beforeEach(() => {
  for (const double of [
    pollBudget,
    pollGithub,
    pollOutcomeSignals,
    underReserve,
    writePollStamp,
  ]) {
    vi.mocked(double).mockReset();
  }
  vi.mocked(pollGithub).mockResolvedValue(RECORDS);
  vi.mocked(pollOutcomeSignals).mockResolvedValue(SIGNALS);
  vi.mocked(underReserve).mockResolvedValue(undefined);
  vi.mocked(pollBudget).mockReturnValue(BUDGET);
});

describe("pollOnce: the GitHub records, then the outcome signals", () => {
  it("returns the records' events, then the signals' events, once both succeed", async () => {
    const { context } = ctx();

    expect(await pollOnce(context, LEDGER, REPO, undefined)).toEqual({
      ok: true,
      events: [GITHUB_EVENT, GITHUB_EVENT],
    });
  });

  it("passes on the signals' warnings, so a capped listing still lets the poll succeed", async () => {
    vi.mocked(pollOutcomeSignals).mockResolvedValue({
      ...SIGNALS,
      warnings: ["gh api issues/events reached back only to T"],
    });

    expect(await pollOnce(ctx().context, LEDGER, REPO, undefined)).toEqual({
      ok: true,
      events: [GITHUB_EVENT, GITHUB_EVENT],
      warnings: ["gh api issues/events reached back only to T"],
    });
  });

  it("asks GitHub for the repo, and bounds it by --since only when one is given", async () => {
    const { context } = ctx();

    await pollOnce(context, LEDGER, REPO, "2026-01-05T00:00:00Z");
    expect(pollGithub).toHaveBeenLastCalledWith(
      expect.objectContaining({ repo: REPO, since: "2026-01-05T00:00:00Z" }),
    );

    await pollOnce(context, LEDGER, REPO, undefined);
    expect(vi.mocked(pollGithub).mock.lastCall?.[0]).not.toHaveProperty(
      "since",
    );
  });
});

describe("pollOnce: a one-shot poll leaves no freshness stamp (#2459)", () => {
  it("writes no stamp once both halves succeed, so the session start that polled never makes the next one skip", async () => {
    const { context } = ctx();

    expect(await pollOnce(context, LEDGER, REPO, undefined)).toEqual({
      ok: true,
      events: [GITHUB_EVENT, GITHUB_EVENT],
    });
    expect(writePollStamp).not.toHaveBeenCalled();
  });

  it("writes no stamp when the records fail, and names GitHub", async () => {
    vi.mocked(pollGithub).mockResolvedValue({ ok: false, message: "down" });

    expect(await pollOnce(ctx().context, LEDGER, REPO, undefined)).toEqual({
      ok: false,
      message: "down",
      field: "github",
    });
    expect(pollOutcomeSignals).not.toHaveBeenCalled();
    expect(writePollStamp).not.toHaveBeenCalled();
  });

  it("writes no stamp when the signals fail, and names the signal's own field", async () => {
    vi.mocked(pollOutcomeSignals).mockResolvedValue({
      ok: false,
      message: "bad owner",
      field: "config",
    });

    expect(await pollOnce(ctx().context, LEDGER, REPO, undefined)).toEqual({
      ok: false,
      message: "bad owner",
      field: "config",
    });
    expect(writePollStamp).not.toHaveBeenCalled();
  });
});

describe("pollOnce: the rate reserve and the request budget (#2517)", () => {
  it("lists nothing and records nothing under the reserve, and succeeds with the reason as its warning", async () => {
    vi.mocked(underReserve).mockResolvedValue(
      "GitHub has 10 core requests left ... resets at 2026-02-01T00:00:00.000Z",
    );
    const { context } = ctx();

    expect(await pollOnce(context, LEDGER, REPO, undefined)).toEqual({
      ok: true,
      events: [],
      warnings: [
        "GitHub has 10 core requests left ... resets at 2026-02-01T00:00:00.000Z",
      ],
    });
    expect(underReserve).toHaveBeenCalledWith(context.deps.runner);
    expect(pollBudget).not.toHaveBeenCalled();
    expect(pollGithub).not.toHaveBeenCalled();
    expect(pollOutcomeSignals).not.toHaveBeenCalled();
  });

  it("makes one budget over the runner, and hands it to both the records and the signals", async () => {
    const { context } = ctx();

    await pollOnce(context, LEDGER, REPO, undefined);

    expect(pollBudget).toHaveBeenCalledTimes(1);
    expect(pollBudget).toHaveBeenCalledWith(context.deps.runner);
    expect(pollGithub).toHaveBeenCalledWith(
      expect.objectContaining({ runner: context.deps.runner, budget: BUDGET }),
    );
    expect(pollOutcomeSignals).toHaveBeenCalledWith(
      context,
      LEDGER,
      REPO,
      BUDGET,
    );
  });

  it("checks the reserve before it makes the budget or lists anything", async () => {
    await pollOnce(ctx().context, LEDGER, REPO, undefined);

    const order = (double: unknown) =>
      vi.mocked(double as typeof underReserve).mock.invocationCallOrder[0] ?? 0;
    expect(order(underReserve)).toBeLessThan(order(pollBudget));
    expect(order(pollBudget)).toBeLessThan(order(pollGithub));
  });
});

describe("pollOnce: a spent share and the warnings (#2517)", () => {
  it("records nothing more and warns, still succeeding, when the records' listings run out of their share", async () => {
    vi.mocked(pollGithub).mockRejectedValue(new BudgetSpent("windowed", 50));

    expect(await pollOnce(ctx().context, LEDGER, REPO, undefined)).toEqual({
      ok: true,
      events: [],
      warnings: [
        "The windowed share of the poll's gh request budget (50 calls) ran out before the issue, pull request and label event listings finished, so this poll recorded nothing. The next poll lists them again from the same start.",
      ],
    });
    // The signals would move the records' start past what they did not list.
    expect(pollOutcomeSignals).not.toHaveBeenCalled();
  });

  it("passes any other failure of the records on", async () => {
    vi.mocked(pollGithub).mockRejectedValue(new Error("boom"));

    await expect(
      pollOnce(ctx().context, LEDGER, REPO, undefined),
    ).rejects.toThrow("boom");
  });

  it("passes on the records' warnings, then the signals'", async () => {
    vi.mocked(pollGithub).mockResolvedValue({
      ...RECORDS,
      warnings: ["the ready pass stopped"],
    });
    vi.mocked(pollOutcomeSignals).mockResolvedValue({
      ...SIGNALS,
      warnings: ["the overturns pass stopped"],
    });

    expect(await pollOnce(ctx().context, LEDGER, REPO, undefined)).toEqual({
      ok: true,
      events: [GITHUB_EVENT, GITHUB_EVENT],
      warnings: ["the ready pass stopped", "the overturns pass stopped"],
    });
  });
});
