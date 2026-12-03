import { resolve } from "node:path";
import { hookCpu, type HookCpu, type HookCpuRow } from "../flow/index.js";
import { HOOK_TIMES_FILE, parseHookTimes } from "../hook/index.js";
import {
  mainRoot,
  type Command,
  type CommandContext,
  type FileSystem,
} from "../runtime/index.js";
import { hooksHelp } from "./flow-hooks-help.js";

const HOUR_MS = 3_600_000;

const NO_ROOT =
  "Cannot find the main checkout root for the hook-times file. Run inside the repository, set KORE_ROOT to its root, or pass --file <path>.";
const MINUTE_MS = 60_000;

interface Window {
  since: Date;
  until: Date;
}

function instant(
  value: string | boolean | undefined,
  name: string,
  fallback: Date,
): Date | { error: string } {
  if (value === undefined) {
    return fallback;
  }
  const parsed = typeof value === "string" ? new Date(value) : undefined;
  if (parsed === undefined || Number.isNaN(parsed.getTime())) {
    return {
      error: `Invalid --${name} "${String(value)}". Use an ISO 8601 UTC time such as 2026-11-29T10:00:00Z.`,
    };
  }
  return parsed;
}

function windowOf(
  options: CommandContext["options"],
  now: Date,
): Window | { error: string } {
  const until = instant(options["until"], "until", now);
  if ("error" in until) {
    return until;
  }
  const since = instant(
    options["since"],
    "since",
    new Date(until.getTime() - HOUR_MS),
  );
  if ("error" in since) {
    return since;
  }
  if (since.getTime() >= until.getTime()) {
    return {
      error: `Invalid --since ${since.toISOString()}: it must be before --until ${until.toISOString()}, so the window has a length. Swap them, or give a later --until.`,
    };
  }
  return { since, until };
}

const rowLine = (row: HookCpuRow) =>
  `  ${row.hook}: ${row.calls} runs, ${row.cpuSeconds} CPU-s`;

async function timesPath({
  deps,
  options,
}: CommandContext): Promise<string | undefined> {
  const given = options["file"];
  if (typeof given === "string") {
    return resolve(deps.cwd, given);
  }
  const main = await mainRoot(deps);
  return main === undefined ? undefined : resolve(main, HOOK_TIMES_FILE);
}

async function textOf(
  fs: FileSystem,
  path: string,
): Promise<string | undefined> {
  try {
    return await fs.readFile(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

interface Read {
  path: string;
  found: boolean;
  skipped: number;
}

function text(figures: HookCpu, window: Window, read: Read): string {
  const lines = [
    `Hook CPU from ${window.since.toISOString()} to ${window.until.toISOString()} (${figures.minutes} minutes)`,
    `Hook runs: ${figures.calls}, ${figures.perMinute.calls} per minute, from ${figures.sessions} sessions`,
    `CPU: ${figures.cpuSeconds} s, ${figures.perMinute.cpuSeconds} CPU-seconds per minute, ${figures.cpuShare} of one CPU`,
    ...(figures.byHook.length === 0
      ? ["By hook: no hook ran in the window"]
      : ["By hook:", ...figures.byHook.map(rowLine)]),
  ];
  if (!read.found) {
    lines.push(
      `No hook-times file at ${read.path}: hook runs are timed only while hook-server is on in the local overlay.`,
    );
  }
  if (read.skipped > 0) {
    lines.push(`skipped ${read.skipped} malformed line(s)`);
  }
  return `${lines.join("\n")}\n`;
}

function fail(context: CommandContext, message: string, code: number): number {
  context.deps.stderr(
    context.json ? `${JSON.stringify({ error: message })}\n` : `${message}\n`,
  );
  return code;
}

export const hooks: Command = {
  help: hooksHelp,
  summary:
    "print the hook runs of a window: calls and CPU seconds per minute, the share of one CPU, and each hook's part; writes nothing",
  options: {
    since: "string",
    until: "string",
    file: "string",
  },
  async run(context) {
    const { deps, json } = context;
    const window = windowOf(context.options, deps.clock.now());
    if ("error" in window) {
      return fail(context, window.error, 2);
    }
    const path = await timesPath(context);
    if (path === undefined) {
      return fail(context, NO_ROOT, 1);
    }
    const found = await textOf(deps.fs, path);
    const parsed = parseHookTimes(found ?? "", window);
    const minutes =
      (window.until.getTime() - window.since.getTime()) / MINUTE_MS;
    const figures = hookCpu(parsed.times, minutes);
    const read = {
      path,
      found: found !== undefined,
      skipped: parsed.skipped,
    };
    deps.stdout(
      json
        ? `${JSON.stringify({
            ...figures,
            since: window.since.toISOString(),
            until: window.until.toISOString(),
            file: read.path,
            fileFound: read.found,
            skippedLines: read.skipped,
          })}\n`
        : text(figures, window, read),
    );
    return 0;
  },
};
