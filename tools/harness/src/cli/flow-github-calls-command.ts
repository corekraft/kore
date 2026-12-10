import { githubCallers, type GithubCallers } from "../flow/index.js";
import type { Command, CommandContext } from "../runtime/index.js";
import { parseWindowFlags } from "./flow-commands-flags.js";
import { githubCallsHelp } from "./flow-github-calls-help.js";
import { openLedger } from "./ledger-commands.js";

const DAY_MS = 86_400_000;

interface Window {
  since: Date;
  until: Date;
}

function windowOf(context: CommandContext): Window | { error: string } {
  const times = parseWindowFlags(context.options);
  if ("error" in times) {
    return times;
  }
  const until = times.until ?? context.deps.clock.now();
  const since = times.since ?? new Date(until.getTime() - DAY_MS);
  if (since.getTime() >= until.getTime()) {
    return {
      error: `Invalid window: --since ${since.toISOString()} is not before --until ${until.toISOString()}, so the window has no length. Give a --since before the --until, or a later --until.`,
    };
  }
  return { since, until };
}

function text(figures: GithubCallers, window: Window, skipped: number): string {
  const lines = [
    `GitHub calls from ${window.since.toISOString()} to ${window.until.toISOString()}: ${figures.requests} requests`,
    ...(figures.requests === 0 ? ["No gh calls recorded in this window."] : []),
    ...(figures.callers.length === 0
      ? []
      : [
          "Largest callers:",
          ...figures.callers.map(
            (c) => `  ${c.role ?? "no role"} ${c.command}: ${c.requests}`,
          ),
        ]),
    ...(figures.pulls.length === 0
      ? ["Merged pull requests: none in this window"]
      : [
          "Merged pull requests:",
          ...figures.pulls.map((p) => `  #${p.number}: ${p.requests} requests`),
        ]),
    `Not attributed to a merged pull request: ${figures.unattributed} requests`,
    "Counts the gh calls agents type; the harness runner's requests and the rate limit are not included.",
    ...(skipped > 0 ? [`skipped ${skipped} malformed line(s)`] : []),
  ];
  return `${lines.join("\n")}\n`;
}

function fail(context: CommandContext, message: string, code: number): number {
  context.deps.stderr(
    context.json ? `${JSON.stringify({ error: message })}\n` : `${message}\n`,
  );
  return code;
}

export const githubCalls: Command = {
  help: githubCallsHelp,
  summary:
    "print the gh calls of a window: the ten largest callers by role and command, and the requests each merged pull request made; writes nothing",
  options: {
    since: "string",
    until: "string",
    ledger: "string",
  },
  async run(context) {
    const window = windowOf(context);
    if ("error" in window) {
      return fail(context, window.error, 2);
    }
    const opened = await openLedger(context);
    if ("error" in opened) {
      return fail(context, opened.error, 1);
    }
    const { events, skipped } = await opened.ledger.list({});
    const figures = githubCallers(events, [
      window.since.getTime(),
      window.until.getTime(),
    ]);
    context.deps.stdout(
      context.json
        ? `${JSON.stringify({
            since: window.since.toISOString(),
            until: window.until.toISOString(),
            ...figures,
            skippedLines: skipped,
          })}\n`
        : text(figures, window, skipped),
    );
    return 0;
  },
};
