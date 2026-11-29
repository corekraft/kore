// The figures of `flow hooks`: how many hook runs the window held and the CPU they used, per minute and per hook. Pure: the events come in, figures come out.
import type { LedgerEvent } from "../ledger/index.js";

export interface HookCpuRow {
  hook: string;
  calls: number;
  cpuSeconds: number;
}

export interface HookCpu {
  /** The window's length in minutes; the command rejects a window that is not positive. */
  minutes: number;
  /** Hook runs the window holds. */
  calls: number;
  /** Distinct sessions that ran a hook in the window: the agent count the CPU is set against. */
  sessions: number;
  cpuSeconds: number;
  perMinute: { calls: number; cpuSeconds: number };
  /** The share of one CPU the hooks used per minute: CPU seconds per minute over 60. */
  cpuShare: number;
  /** The hooks by CPU, the most first, then by name. */
  byHook: HookCpuRow[];
}

const round = (value: number) => Math.round(value * 100) / 100;

/** CPU seconds from the milliseconds a hook.time event carries. */
const seconds = (cpuMs: number | undefined) => (cpuMs ?? 0) / 1000;

/** Sums the hook.time events of one window, which lasted `minutes` minutes. */
export function hookCpu(
  events: readonly LedgerEvent[],
  minutes: number,
): HookCpu {
  const byName = new Map<string, HookCpuRow>();
  for (const event of events) {
    const hook = event.hook ?? "unnamed";
    const row = byName.get(hook) ?? { hook, calls: 0, cpuSeconds: 0 };
    row.calls += 1;
    row.cpuSeconds += seconds(event.cpuMs);
    byName.set(hook, row);
  }
  const byHook = [...byName.values()]
    .map((row) => ({ ...row, cpuSeconds: round(row.cpuSeconds) }))
    .sort(
      (a, b) => b.cpuSeconds - a.cpuSeconds || a.hook.localeCompare(b.hook),
    );
  const cpuSeconds = round(
    events.reduce((sum, event) => sum + seconds(event.cpuMs), 0),
  );
  return {
    minutes,
    calls: events.length,
    sessions: new Set(events.map((event) => event.session)).size,
    cpuSeconds,
    perMinute: {
      calls: round(events.length / minutes),
      cpuSeconds: round(cpuSeconds / minutes),
    },
    cpuShare: round(cpuSeconds / minutes / 60),
    byHook,
  };
}
