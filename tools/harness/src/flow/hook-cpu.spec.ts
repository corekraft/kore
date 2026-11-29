// The flow hooks figures: hook calls and CPU seconds per minute, from hook.time events. Pure: the events are given.
import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { hookCpu } from "./hook-cpu.js";

const timing = (hook: string, cpuMs: number, session = "s1"): LedgerEvent =>
  ({
    schema: 1,
    id: `${hook}-${cpuMs}-${session}`,
    source: "claude",
    kind: "hook.time",
    occurredAt: "2026-11-29T10:00:00.000Z",
    recordedAt: "2026-11-29T10:00:00.000Z",
    session,
    hook,
    cpuMs,
  }) as LedgerEvent;

describe("hook CPU figures", () => {
  it("counts the calls and sums their CPU seconds", () => {
    const figures = hookCpu(
      [timing("guard", 400), timing("guard", 600), timing("feedback", 250)],
      10,
    );
    expect(figures.calls).toBe(3);
    expect(figures.cpuSeconds).toBe(1.25);
  });

  it("divides the totals by the window's minutes", () => {
    const figures = hookCpu(
      [timing("guard", 30_000), timing("feedback", 30_000)],
      2,
    );
    expect(figures.perMinute).toEqual({ calls: 1, cpuSeconds: 30 });
    expect(figures.minutes).toBe(2);
  });

  it("says what share of one CPU the hooks used per minute", () => {
    const figures = hookCpu([timing("guard", 30_000)], 1);
    expect(figures.cpuShare).toBe(0.5);
  });

  it("counts each distinct session once", () => {
    const figures = hookCpu(
      [
        timing("guard", 1, "a"),
        timing("guard", 1, "a"),
        timing("guard", 1, "b"),
      ],
      1,
    );
    expect(figures.sessions).toBe(2);
  });

  it("breaks the totals down by hook, the most CPU first, then by name", () => {
    const figures = hookCpu(
      [timing("feedback", 100), timing("guard", 900), timing("context", 100)],
      1,
    );
    expect(figures.byHook.map((row) => row.hook)).toEqual([
      "guard",
      "context",
      "feedback",
    ]);
    expect(figures.byHook[0]).toEqual({
      hook: "guard",
      calls: 1,
      cpuSeconds: 0.9,
    });
  });

  it("reads zero everywhere, not NaN, when no hook ran", () => {
    expect(hookCpu([], 60)).toEqual({
      minutes: 60,
      calls: 0,
      sessions: 0,
      cpuSeconds: 0,
      perMinute: { calls: 0, cpuSeconds: 0 },
      cpuShare: 0,
      byHook: [],
    });
  });
});
