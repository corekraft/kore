export interface HookRun {
  hook: string;
  cpuMs: number;
  session?: string;
}

export interface HookCpuRow {
  hook: string;
  calls: number;
  cpuSeconds: number;
}

export interface HookCpu {
  minutes: number;
  calls: number;
  sessions: number;
  cpuSeconds: number;
  perMinute: { calls: number; cpuSeconds: number };
  cpuShare: number;
  byHook: HookCpuRow[];
}

const round = (value: number) => Math.round(value * 100) / 100;

const seconds = (cpuMs: number) => cpuMs / 1000;

export function hookCpu(events: readonly HookRun[], minutes: number): HookCpu {
  const byName = new Map<string, HookCpuRow>();
  for (const event of events) {
    const row = byName.get(event.hook) ?? {
      hook: event.hook,
      calls: 0,
      cpuSeconds: 0,
    };
    row.calls += 1;
    row.cpuSeconds += seconds(event.cpuMs);
    byName.set(event.hook, row);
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
    sessions: new Set(
      events.flatMap((event) =>
        event.session === undefined ? [] : [event.session],
      ),
    ).size,
    cpuSeconds,
    perMinute: {
      calls: round(events.length / minutes),
      cpuSeconds: round(cpuSeconds / minutes),
    },
    cpuShare: round(cpuSeconds / minutes / 60),
    byHook,
  };
}
