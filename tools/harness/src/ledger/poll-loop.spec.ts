import { describe, expect, it, vi } from "vitest";
import type { Clock } from "../runtime/index.js";
import { pollEvery, type PollStep } from "./poll-loop.js";

const PERIOD = 300_000;

/** A clock the spec moves by hand: sleeping advances it, and the spec records each sleep. */
function fakeClock(start = Date.parse("2026-11-29T10:00:00Z")) {
  let now = start;
  const sleeps: number[] = [];
  const clock: Clock = {
    now: () => new Date(now),
    sleep: vi.fn(async (ms: number) => {
      sleeps.push(ms);
      now += ms;
    }),
  };
  return {
    clock,
    sleeps,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const RECORDED: PollStep = { ok: true, summary: "recorded 2 github event(s)" };

describe("pollEvery: one poll each period", () => {
  it("polls once per period until stopped", async () => {
    const { clock, sleeps } = fakeClock();
    const poll = vi.fn(async (): Promise<PollStep> => RECORDED);

    await pollEvery({
      everyMs: PERIOD,
      clock,
      poll,
      log: vi.fn(),
      stopped: () => poll.mock.calls.length >= 3,
    });

    expect(poll).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([PERIOD, PERIOD, PERIOD]);
  });

  it("counts the time a poll takes against its period, so polls keep their rhythm", async () => {
    const fake = fakeClock();
    let polls = 0;
    const poll = vi.fn(async (): Promise<PollStep> => {
      fake.advance(100_000);
      polls++;
      return RECORDED;
    });

    await pollEvery({
      everyMs: PERIOD,
      clock: fake.clock,
      poll,
      log: vi.fn(),
      stopped: () => polls >= 2,
    });

    expect(fake.sleeps).toEqual([PERIOD - 100_000, PERIOD - 100_000]);
  });

  it("never sleeps a negative time when a poll outlasts its period", async () => {
    const fake = fakeClock();
    let polls = 0;

    await pollEvery({
      everyMs: PERIOD,
      clock: fake.clock,
      poll: async () => {
        fake.advance(PERIOD * 2);
        polls++;
        return RECORDED;
      },
      log: vi.fn(),
      stopped: () => polls >= 1,
    });

    expect(fake.sleeps).toEqual([0]);
  });

  it("polls nothing when it is stopped before the first period", async () => {
    const { clock } = fakeClock();
    const poll = vi.fn(async (): Promise<PollStep> => RECORDED);

    await pollEvery({
      everyMs: PERIOD,
      clock,
      poll,
      log: vi.fn(),
      stopped: () => true,
    });

    expect(poll).not.toHaveBeenCalled();
  });
});

describe("pollEvery: a failed poll does not stop the loop", () => {
  it("logs a failed poll and polls again in the next period", async () => {
    const { clock, sleeps } = fakeClock();
    const log = vi.fn();
    const steps: PollStep[] = [
      { ok: false, message: "gh pr list failed: exit code 1" },
      RECORDED,
    ];
    let polls = 0;

    await pollEvery({
      everyMs: PERIOD,
      clock,
      poll: async () => steps[polls++] ?? RECORDED,
      log,
      stopped: () => polls >= 2,
    });

    expect(log).toHaveBeenNthCalledWith(
      1,
      "poll failed: gh pr list failed: exit code 1",
    );
    expect(log).toHaveBeenNthCalledWith(2, "recorded 2 github event(s)");
    expect(sleeps).toEqual([PERIOD, PERIOD]);
  });

  it("logs a poll that throws and keeps polling", async () => {
    const { clock } = fakeClock();
    const log = vi.fn();
    let polls = 0;

    await pollEvery({
      everyMs: PERIOD,
      clock,
      poll: async () => {
        polls++;
        if (polls === 1) {
          throw new Error("spawn gh ENOENT");
        }
        return RECORDED;
      },
      log,
      stopped: () => polls >= 2,
    });

    expect(log).toHaveBeenNthCalledWith(1, "poll failed: spawn gh ENOENT");
    expect(log).toHaveBeenNthCalledWith(2, "recorded 2 github event(s)");
  });

  it("logs nothing but the poll's own line when every poll succeeds", async () => {
    const { clock } = fakeClock();
    const log = vi.fn();
    let polls = 0;

    await pollEvery({
      everyMs: PERIOD,
      clock,
      poll: async () => {
        polls++;
        return RECORDED;
      },
      log,
      stopped: () => polls >= 1,
    });

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("recorded 2 github event(s)");
  });
});
