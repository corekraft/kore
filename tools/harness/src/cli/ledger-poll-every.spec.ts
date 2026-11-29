import { beforeEach, describe, expect, it, vi } from "vitest";
import { pollEvery, writePollStamp, type Ledger } from "../ledger/index.js";
import { GITHUB_EVENT, LEDGER_PATH, ctx } from "./ledger-command-support.js";
import { pollEveryPeriod } from "./ledger-poll-every.js";
import { pollOnce } from "./ledger-poll-once.js";

// The loop, one poll and the stamp are doubles: their own specs cover them (ADR 0098).
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  pollEvery: vi.fn(),
  writePollStamp: vi.fn(),
}));
vi.mock("./ledger-poll-once.js");

const REPO = "corekraft/kore";
const SINCE = "2026-01-05T00:00:00Z";
const LEDGER = { path: LEDGER_PATH } as unknown as Ledger;

beforeEach(() => {
  vi.mocked(pollEvery).mockReset();
  vi.mocked(writePollStamp).mockReset();
  vi.mocked(pollOnce).mockReset();
  vi.mocked(pollOnce).mockResolvedValue({
    ok: true,
    events: [GITHUB_EVENT, GITHUB_EVENT],
  });
});

describe("pollEveryPeriod: the loop polls once each period (#2408)", () => {
  it("runs the loop at the period in milliseconds, on the context's clock", async () => {
    const { context, deps } = ctx();

    await pollEveryPeriod(context, LEDGER, REPO, undefined, 300_000);
    expect(pollEvery).toHaveBeenCalledWith(
      expect.objectContaining({ everyMs: 300_000, clock: deps.clock }),
    );
  });

  it("prints each line the loop logs, to stdout", async () => {
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      loop.log("poll failed: rate");
    });
    const { context, deps } = ctx();

    await pollEveryPeriod(context, LEDGER, REPO, undefined, 300_000);
    expect(deps.stdout).toHaveBeenCalledWith("poll failed: rate\n");
  });

  it("maps a poll that recorded to its count, and a failed poll to its message", async () => {
    const steps: unknown[] = [];
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      steps.push(await loop.poll());
      vi.mocked(pollOnce).mockResolvedValue({
        ok: false,
        message: "rate",
        field: "github",
      });
      steps.push(await loop.poll());
    });

    await pollEveryPeriod(ctx().context, LEDGER, REPO, undefined, 300_000);
    expect(steps).toEqual([
      { ok: true, summary: "recorded 2 github event(s)" },
      { ok: false, message: "rate" },
    ]);
  });

  it("stamps the ledger with the context's clock after each poll that succeeds (#2459)", async () => {
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      await loop.poll();
    });
    const { context, deps } = ctx();

    await pollEveryPeriod(context, LEDGER, REPO, undefined, 300_000);
    expect(writePollStamp).toHaveBeenCalledTimes(1);
    expect(writePollStamp).toHaveBeenCalledWith(
      deps.fs,
      deps.clock,
      LEDGER_PATH,
    );
  });

  it("writes no stamp after a poll that fails, so the next session start still polls (#2459)", async () => {
    vi.mocked(pollOnce).mockResolvedValue({
      ok: false,
      message: "rate",
      field: "github",
    });
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      await loop.poll();
    });

    await pollEveryPeriod(ctx().context, LEDGER, REPO, undefined, 300_000);
    expect(writePollStamp).not.toHaveBeenCalled();
  });

  it("gives every poll the ledger, the repo and the --since it was given", async () => {
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      await loop.poll();
      await loop.poll();
    });
    const { context } = ctx();

    await pollEveryPeriod(context, LEDGER, REPO, SINCE, 300_000);
    expect(pollOnce).toHaveBeenCalledTimes(2);
    expect(pollOnce).toHaveBeenLastCalledWith(context, LEDGER, REPO, SINCE);
  });
});

describe("pollEveryPeriod: a poll that read a listing only in part (#2481)", () => {
  it("adds each warning of a poll that succeeded to its summary, and the poll still succeeds", async () => {
    vi.mocked(pollOnce).mockResolvedValue({
      ok: true,
      events: [GITHUB_EVENT],
      warnings: ["events reached back only to T"],
    });
    const steps: unknown[] = [];
    vi.mocked(pollEvery).mockImplementation(async (loop) => {
      steps.push(await loop.poll());
    });

    await pollEveryPeriod(ctx().context, LEDGER, REPO, undefined, 300_000);
    expect(steps).toEqual([
      {
        ok: true,
        summary:
          "recorded 1 github event(s)\nwarning: events reached back only to T",
      },
    ]);
  });
});
