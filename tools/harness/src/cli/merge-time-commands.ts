import {
  CallLogError,
  durationMs,
  mergeTimeReport,
  readCallLog,
  readMergeTimes,
  ReadError,
  requestReport,
  type MergeTimeReport,
  type PushedMerge,
  type RequestReport,
} from "../merge-time/index.js";
import {
  REPOSITORY_OPTIONS,
  type Command,
  type CommandContext,
} from "../runtime/index.js";
import { JudgeError } from "../judge/index.js";
import { repoOf } from "./judge-shared.js";
import { mergeTimeHelp, mergeTimeRequestsHelp } from "./merge-time-help.js";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MINUTE_MS = 60_000;
const USAGE_ERROR = 2;
const FAILURE = 1;
const LOG_VARIABLE = "KORE_GH_CALL_LOG";
const NO_LOG_DIRECTORY = `No call log directory is set. Set ${LOG_VARIABLE} to the directory that the gh wrapper writes, or pass --log <dir>, then rerun \`harness merge-time requests\`.`;

type LimitFlag = { ok: true; value: number } | { ok: false; error: string };

function limitOf(
  raw: string | boolean | undefined,
  command: "report" | "requests",
): LimitFlag {
  if (raw === undefined) {
    return { ok: true, value: DEFAULT_LIMIT };
  }
  const value =
    typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
  if (value >= 1 && value <= MAX_LIMIT) {
    return { ok: true, value };
  }
  const given = typeof raw === "string" ? `"${raw}"` : "no value";
  return {
    ok: false,
    error: `--limit takes a whole number from 1 to ${MAX_LIMIT}; it got ${given}. Rerun \`harness merge-time ${command} --limit ${DEFAULT_LIMIT}\`, or leave the flag out.`,
  };
}

const minutesText = (ms: number | null) =>
  `${((ms ?? 0) / MINUTE_MS).toFixed(1)} minutes`;

function textOf(report: MergeTimeReport): string {
  const skipped =
    report.skipped === 0
      ? ""
      : `, and ${report.skipped} are not counted because their last commit has no check run with a start time, or has more than 100 checks`;
  return `${report.counted} merged pull requests have a push time${skipped}. Middle: ${minutesText(report.middleMs)} from push to merge. Slowest of 9 in 10: ${minutesText(report.slowestMs)}.\n`;
}

function jsonOf(report: MergeTimeReport, merges: readonly PushedMerge[]) {
  return {
    counted: report.counted,
    skipped: report.skipped,
    middleMinutes: (report.middleMs ?? 0) / MINUTE_MS,
    slowestOfNineInTenMinutes: (report.slowestMs ?? 0) / MINUTE_MS,
    merges: merges.map((merge) => ({
      ...merge,
      minutes: durationMs(merge) / MINUTE_MS,
    })),
  };
}

function emptyReasonOf(report: MergeTimeReport): string {
  if (report.skipped === 0) {
    return "GitHub lists no merged pull request, so there is no merge to time. Merge a pull request, then rerun `harness merge-time report`.";
  }
  return `None of the ${report.skipped} merged pull requests has a push time: each one's last commit has no check run with a start time, or has more than 100 checks. Check one with \`gh pr checks <pr>\`, or read more merges with \`harness merge-time report --limit <n>\` to find one that can be timed.`;
}

function failWith(context: CommandContext, message: string, code: number) {
  const prefix = context.json ? `${JSON.stringify({ error: message })}\n` : "";
  context.deps.stderr(`${prefix}${message}\n`);
  return code;
}

async function runReport(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const limit = limitOf(context.options["limit"], "report");
  if (!limit.ok) {
    return failWith(context, limit.error, USAGE_ERROR);
  }
  try {
    const root = await deps.root();
    const repo = await repoOf(context);
    const read = await readMergeTimes(deps.runner, root, repo, limit.value);
    const report = mergeTimeReport(read.merges, read.skipped);
    if (report.counted === 0) {
      return failWith(context, emptyReasonOf(report), FAILURE);
    }
    deps.stdout(
      json
        ? `${JSON.stringify(jsonOf(report, read.merges))}\n`
        : textOf(report),
    );
    return 0;
  } catch (error) {
    if (error instanceof ReadError || error instanceof JudgeError) {
      return failWith(context, error.message, FAILURE);
    }
    throw error;
  }
}

export const mergeTimeReportCommand: Command = {
  summary:
    "print the middle and the slowest of 9 in 10 of the time from push to merge",
  options: { ...REPOSITORY_OPTIONS, limit: "string" },
  help: mergeTimeHelp,
  run: runReport,
};

const requestsCountText = (count: number) =>
  count === 1 ? "1 request" : `${count} requests`;

const knownText = (known: number) =>
  known === 1 ? "1 known merge" : `${known} known merges`;

function requestLinesOf(report: RequestReport): string {
  return report.merges
    .map((row) =>
      row.requests === null
        ? `#${row.number}: not known: no call of the log falls from its push to its merge\n`
        : `#${row.number}: ${requestsCountText(row.requests)} from push to merge\n`,
    )
    .join("");
}

function requestTextOf(report: RequestReport, skipped: number): string {
  const known = report.merges.length - report.notKnown;
  const unknown =
    report.notKnown === 0
      ? ""
      : ` ${report.notKnown} ${report.notKnown === 1 ? "merge is" : "merges are"} not known.`;
  const notRead =
    report.malformed === 0
      ? ""
      : `${report.malformed} lines of the log are not read: each needs a time and five fields.\n`;
  const notCounted =
    skipped === 0
      ? ""
      : `${skipped} merged pull requests are not counted, because their last commit has no check run with a start time, or has more than 100 checks.\n`;
  return `${requestLinesOf(report)}${notRead}${notCounted}Sum: ${requestsCountText(report.sum)} for ${knownText(known)}.${unknown}\n`;
}

function requestJsonOf(
  report: RequestReport,
  merges: readonly PushedMerge[],
  skipped: number,
) {
  return {
    sum: report.sum,
    notKnown: report.notKnown,
    skipped,
    malformed: report.malformed,
    merges: merges.map((merge, index) => ({
      ...merge,
      requests: report.merges[index]?.requests ?? null,
    })),
  };
}

function logDirectoryOf(context: CommandContext): string | undefined {
  const flag = context.options["log"];
  if (typeof flag === "string") {
    return flag;
  }
  const variable = context.deps.env[LOG_VARIABLE];
  return variable === undefined || variable === "" ? undefined : variable;
}

async function runRequests(context: CommandContext): Promise<number> {
  const { deps, json } = context;
  const limit = limitOf(context.options["limit"], "requests");
  if (!limit.ok) {
    return failWith(context, limit.error, USAGE_ERROR);
  }
  const dir = logDirectoryOf(context);
  if (dir === undefined) {
    return failWith(context, NO_LOG_DIRECTORY, FAILURE);
  }
  try {
    const calls = await readCallLog(deps.fs, dir);
    const root = await deps.root();
    const repo = await repoOf(context);
    const read = await readMergeTimes(deps.runner, root, repo, limit.value);
    if (read.merges.length === 0) {
      return failWith(
        context,
        "No merged pull request has a push time, so there are no requests to count. Run `harness merge-time report` to see which merges are skipped, then rerun `harness merge-time requests`.",
        FAILURE,
      );
    }
    const report = requestReport(read.merges, calls);
    deps.stdout(
      json
        ? `${JSON.stringify(requestJsonOf(report, read.merges, read.skipped))}\n`
        : requestTextOf(report, read.skipped),
    );
    return 0;
  } catch (error) {
    if (
      error instanceof ReadError ||
      error instanceof JudgeError ||
      error instanceof CallLogError
    ) {
      return failWith(context, error.message, FAILURE);
    }
    throw error;
  }
}

export const mergeTimeRequestsCommand: Command = {
  summary:
    "print the GitHub requests of each merge, from its push to its merge, read from the gh call log",
  options: { ...REPOSITORY_OPTIONS, limit: "string", log: "string" },
  help: mergeTimeRequestsHelp,
  run: runRequests,
};

export const mergeTimeDomain = {
  report: mergeTimeReportCommand,
  requests: mergeTimeRequestsCommand,
} satisfies Record<string, Command>;
