export const HOOK_TIMES_FILE = ".kore/state/hook-times.jsonl";

export interface HookTime {
  at: string;
  hook: string;
  cpuMs: number;
  session?: string;
}

export interface HookTimeWindow {
  since: Date;
  until: Date;
}

export interface HookTimes {
  times: HookTime[];
  skipped: number;
}

export const hookTimeLine = (time: HookTime): string =>
  `${JSON.stringify(time)}\n`;

function timeOf(line: string): HookTime | undefined {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const { at, hook, cpuMs, session } = value as Record<string, unknown>;
  const valid =
    typeof at === "string" &&
    !Number.isNaN(Date.parse(at)) &&
    typeof hook === "string" &&
    hook !== "" &&
    typeof cpuMs === "number" &&
    Number.isFinite(cpuMs) &&
    cpuMs >= 0 &&
    (session === undefined || typeof session === "string");
  return valid ? (value as HookTime) : undefined;
}

export function parseHookTimes(
  text: string,
  window: HookTimeWindow,
): HookTimes {
  const times: HookTime[] = [];
  let skipped = 0;
  for (const line of text.split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    const time = timeOf(line);
    if (time === undefined) {
      skipped += 1;
      continue;
    }
    const at = Date.parse(time.at);
    if (at >= window.since.getTime() && at < window.until.getTime()) {
      times.push(time);
    }
  }
  return { times, skipped };
}
