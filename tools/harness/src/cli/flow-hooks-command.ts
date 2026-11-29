// The `flow hooks` command: the hook runs of a window, their calls and CPU per minute, and each hook's share (#2354). Read-only.
import { hookCpu, type HookCpu, type HookCpuRow } from "../flow/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { hooksHelp } from "./flow-hooks-help.js";
import { openLedger } from "./ledger-commands.js";

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

interface Window {
  since: Date;
  until: Date;
}

/** An ISO time from a flag, or the fallback when the flag is absent; an error when it is not a time. */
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

/** The window the flags name: the last hour ending now by default; an error when it is unreadable or has no length. */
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

/** The human report: the window, the runs, the CPU per minute and its share of one CPU, then each hook. */
function text(figures: HookCpu, window: Window, skipped: number): string {
  const lines = [
    `Hook CPU from ${window.since.toISOString()} to ${window.until.toISOString()} (${figures.minutes} minutes)`,
    `Hook runs: ${figures.calls}, ${figures.perMinute.calls} per minute, from ${figures.sessions} sessions`,
    `CPU: ${figures.cpuSeconds} s, ${figures.perMinute.cpuSeconds} CPU-seconds per minute, ${figures.cpuShare} of one CPU`,
    ...(figures.byHook.length === 0
      ? ["By hook: no hook ran in the window"]
      : ["By hook:", ...figures.byHook.map(rowLine)]),
  ];
  if (skipped > 0) {
    lines.push(`skipped ${skipped} malformed ledger line(s)`);
  }
  return `${lines.join("\n")}\n`;
}

/** Fails with the message on stderr, as JSON when the command was asked for JSON, and returns the exit code. */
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
    ledger: "string",
  },
  async run(context) {
    const { deps, json } = context;
    const window = windowOf(context.options, deps.clock.now());
    if ("error" in window) {
      return fail(context, window.error, 2);
    }
    const opened = await openLedger(context);
    if ("error" in opened) {
      return fail(context, opened.error, 1);
    }
    const listed = await opened.ledger.list({
      kind: "hook.time",
      since: window.since.toISOString(),
      until: window.until.toISOString(),
    });
    const minutes =
      (window.until.getTime() - window.since.getTime()) / MINUTE_MS;
    const figures = hookCpu(listed.events, minutes);
    deps.stdout(
      json
        ? `${JSON.stringify({
            ...figures,
            since: window.since.toISOString(),
            until: window.until.toISOString(),
            skippedLines: listed.skipped,
          })}\n`
        : text(figures, window, listed.skipped),
    );
    return 0;
  },
};
