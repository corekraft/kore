import { describe, expect, it, vi } from "vitest";
import type { Clock, CliDeps, CommandContext } from "../runtime/index.js";
import { holdSyncLoop } from "./hold-sync-loop.js";

const MINUTE = 60_000;

function fakeClock(start = Date.parse("2026-12-19T10:00:00Z")) {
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

function contextOn(clock: Clock) {
  const stderr = vi.fn();
  const runner = vi.fn(() => {
    throw new Error("the loop must not start a process");
  });
  const deps = { clock, runner, stderr } as unknown as CliDeps;
  const context = { json: false, options: {}, deps } as CommandContext;
  return { context, stderr, runner };
}

describe("holdSyncLoop: one run each minute", () => {
  it("runs once a minute and sleeps a minute between runs", async () => {
    const fake = fakeClock();
    const { context } = contextOn(fake.clock);
    const run = vi.fn(async (): Promise<number> => 0);

    await holdSyncLoop({
      context,
      run,
      stopped: () => run.mock.calls.length >= 3,
    });

    expect(run).toHaveBeenCalledTimes(3);
    expect(fake.sleeps).toEqual([MINUTE, MINUTE, MINUTE]);
  });

  it("counts a run's time against its minute, so runs start a minute apart", async () => {
    const fake = fakeClock();
    const { context } = contextOn(fake.clock);
    const starts: number[] = [];
    const run = vi.fn(async (): Promise<number> => {
      starts.push(fake.clock.now().getTime());
      fake.advance(20_000);
      return 0;
    });

    await holdSyncLoop({
      context,
      run,
      stopped: () => run.mock.calls.length >= 3,
    });

    expect(starts.map((at) => at - starts[0]!)).toEqual([
      0,
      MINUTE,
      2 * MINUTE,
    ]);
  });

  it("starts the next run at once when a run outlasts its minute", async () => {
    const fake = fakeClock();
    const { context } = contextOn(fake.clock);
    const starts: number[] = [];
    const run = vi.fn(async (): Promise<number> => {
      starts.push(fake.clock.now().getTime());
      fake.advance(90_000);
      return 0;
    });

    await holdSyncLoop({
      context,
      run,
      stopped: () => run.mock.calls.length >= 3,
    });

    expect(starts.map((at) => at - starts[0]!)).toEqual([0, 90_000, 180_000]);
    expect(fake.sleeps).toEqual([0, 0, 0]);
  });
});

describe("holdSyncLoop: a stopped loop makes no call", () => {
  it("makes no run when it is stopped before the first minute", async () => {
    const fake = fakeClock();
    const { context } = contextOn(fake.clock);
    const run = vi.fn(async (): Promise<number> => 0);

    await holdSyncLoop({ context, run, stopped: () => true });

    expect(run).not.toHaveBeenCalled();
    expect(fake.sleeps).toEqual([]);
  });

  it("makes no run after the loop is stopped during a run", async () => {
    const fake = fakeClock();
    const { context } = contextOn(fake.clock);
    let stop = false;
    const run = vi.fn(async (): Promise<number> => {
      stop = true;
      return 0;
    });

    await holdSyncLoop({ context, run, stopped: () => stop });

    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe("holdSyncLoop: calls only the injected run", () => {
  it("calls the injected run with the given context and starts no other process", async () => {
    const fake = fakeClock();
    const { context, runner } = contextOn(fake.clock);
    const run = vi.fn(async (): Promise<number> => 0);

    await holdSyncLoop({
      context,
      run,
      stopped: () => run.mock.calls.length >= 1,
    });

    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(context);
    expect(runner).not.toHaveBeenCalled();
  });
});

describe("holdSyncLoop: a failed run is logged and the next minute still runs", () => {
  it("logs a non-zero exit on stderr and runs again in the next minute", async () => {
    const fake = fakeClock();
    const { context, stderr } = contextOn(fake.clock);
    const codes = [1, 0];
    const run = vi.fn(async (): Promise<number> => codes.shift() ?? 0);

    await holdSyncLoop({
      context,
      run,
      stopped: () => run.mock.calls.length >= 2,
    });

    expect(stderr).toHaveBeenCalledTimes(1);
    expect(stderr).toHaveBeenCalledWith(
      "poll failed: flag app hold-sync exited with code 1. Run `harness flag app hold-sync` to see its reason.\n",
    );
    expect(run).toHaveBeenCalledTimes(2);
    expect(fake.sleeps).toEqual([MINUTE, MINUTE]);
  });

  it("logs a thrown error on stderr and runs again in the next minute", async () => {
    const fake = fakeClock();
    const { context, stderr } = contextOn(fake.clock);
    let runs = 0;
    const run = vi.fn(async (): Promise<number> => {
      runs++;
      if (runs === 1) {
        throw new Error("spawn harness ENOENT");
      }
      return 0;
    });

    await holdSyncLoop({
      context,
      run,
      stopped: () => runs >= 2,
    });

    expect(stderr).toHaveBeenCalledWith("poll failed: spawn harness ENOENT\n");
    expect(run).toHaveBeenCalledTimes(2);
    expect(fake.sleeps).toEqual([MINUTE, MINUTE]);
  });

  it("writes nothing on stderr for a run that exits 0", async () => {
    const fake = fakeClock();
    const { context, stderr } = contextOn(fake.clock);
    const run = vi.fn(async (): Promise<number> => 0);

    await holdSyncLoop({
      context,
      run,
      stopped: () => run.mock.calls.length >= 2,
    });

    expect(stderr).not.toHaveBeenCalled();
  });
});
