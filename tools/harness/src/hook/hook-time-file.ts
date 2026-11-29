// The hook-times file: one JSON line per hook run, with the CPU it used, beside the ledger and never in it (#2354).
// Hook runs come at about 90 a minute host-wide, and every ledger poll reads the whole ledger, so they keep a file of
// their own. Only a run with hook-server on writes it (hook-time.ts); `flow hooks` reads it. Pure: text in, lines out.

/** Relative to the main checkout root: the git-ignored state directory the ledger lives in. */
export const HOOK_TIMES_FILE = ".kore/state/hook-times.jsonl";

/** One hook run: when it ended, which hook ran, the CPU milliseconds it used, and its session when the host named one. */
export interface HookTime {
  at: string;
  hook: string;
  cpuMs: number;
  session?: string;
}

/** The window a read keeps: from `since`, inclusive, to `until`, exclusive. */
export interface HookTimeWindow {
  since: Date;
  until: Date;
}

export interface HookTimes {
  times: HookTime[];
  /** Lines that were not a hook run: torn writes and hand edits. */
  skipped: number;
}

/** One run as the line the file holds. */
export const hookTimeLine = (time: HookTime): string =>
  `${JSON.stringify(time)}\n`;

/** The run a line holds, or undefined when it is not one. */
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

/** The runs the file's text holds inside the window, and how many lines were not a run. */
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
