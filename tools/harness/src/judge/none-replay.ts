import type { CommandContext, FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import type { ClosedIssue } from "./none-evidence.js";
import {
  REPLAY_WINDOW,
  replayVerdict,
  type ReplayInput,
  type ReplayLabel,
  type ReplayResult,
} from "./none-replay-verdict.js";
import { noneRuleOf } from "./none-rule.js";

export * from "./none-replay-verdict.js";

export const NONE_REPLAY_RECORD = ".kore/judge/none-replay.json";
export const REPLAY_COMMAND = "harness judge replay-none";

export interface NoneReplayRecord extends ReplayInput {
  generatedAt: string;
  result: ReplayResult;
  reasons: string[];
  rule: string;
}

const QUOTED_REVERT = /^Revert "(.*)"(?: \(#\d+\))?$/;
const SQUASHED_REVERT = /^revert(?:\([^)]*\))?!?: (.*\(#\d+\)) \(#\d+\)$/;
const REVERT = /^revert(?:\([^)]*\))?!?: (.*)$/;
const TITLE_NUMBER = /\(#(\d+)\)$/;

function originalOf(title: string): string | undefined {
  return (
    QUOTED_REVERT.exec(title)?.[1] ??
    SQUASHED_REVERT.exec(title)?.[1] ??
    REVERT.exec(title)?.[1]
  );
}

export function revertedTitles(titles: readonly string[]): Set<string> {
  return new Set(
    titles.flatMap((title) => {
      const original = originalOf(title);
      return original === undefined ? [] : [original];
    }),
  );
}

export interface MergedPr {
  number: number;
  title: string;
}

export function mergedOf(stdout: string): MergedPr[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
  }
  if (!Array.isArray(parsed)) {
    throw new JudgeError(
      "gh printed no list of merged pull requests. Check `gh auth status`, then rerun the replay.",
    );
  }
  return parsed.map((pr: unknown) => {
    const entry = pr as { number?: unknown; title?: unknown };
    if (typeof entry.number !== "number" || typeof entry.title !== "string") {
      throw new JudgeError(
        "gh printed a merged pull request without its number or title. Check `gh auth status`, then rerun the replay.",
      );
    }
    return { number: entry.number, title: entry.title };
  });
}

export async function listMerged(
  context: CommandContext,
  root: string,
  repo: string,
  limit: number,
): Promise<MergedPr[]> {
  const done = await context.deps.runner.run(
    "gh",
    [
      "pr",
      "list",
      "--repo",
      repo,
      "--state",
      "merged",
      "--limit",
      String(limit),
      "--json",
      "number,title",
    ],
    { cwd: root },
  );
  if (done.code !== 0) {
    throw new JudgeError(
      `gh could not list the merged pull requests of ${repo}: ${done.stderr.trim()}. Check \`gh auth status\`, then rerun \`${REPLAY_COMMAND} --labels <file>\`.`,
    );
  }
  return mergedOf(done.stdout);
}

const HARNESS_REVERT = /^revert\(harness\): undo refuted idea .+ \(#(\d+)\)$/;

export function revertedNumbers(merged: readonly MergedPr[]): number[] {
  const undone = revertedTitles(merged.map((pr) => pr.title));
  const quoted = merged
    .filter((pr) => undone.has(pr.title))
    .map((pr) => pr.number);
  const titled = [...undone].flatMap((title) => {
    const number = TITLE_NUMBER.exec(title)?.[1];
    return number === undefined ? [] : [Number(number)];
  });
  const numbered = merged.flatMap((pr) => {
    const number = HARNESS_REVERT.exec(pr.title)?.[1];
    return number === undefined ? [] : [Number(number)];
  });
  return [...new Set([...quoted, ...titled, ...numbered])];
}

export function requireReadIssues(
  pr: number,
  hints: Readonly<Record<string, unknown>>,
): void {
  const unread = unreadIssues(
    hints["closedIssues"] as ClosedIssue[] | undefined,
  );
  if (unread.length > 0) {
    throw new JudgeError(
      `pull request #${pr}: ${unread.join("; ")}. Check \`gh auth status\`, then rerun the replay.`,
    );
  }
}

export function unreadIssues(
  closed: readonly ClosedIssue[] | undefined,
): string[] {
  if (closed === undefined) {
    return ["the issues it closes could not be read"];
  }
  return closed.flatMap((issue) =>
    issue.labels === undefined
      ? [
          `closed issue ${issue.ref} could not be read: ${issue.cause ?? "no reason was given"}`,
        ]
      : [],
  );
}

const LABELS: readonly string[] = ["fix", "new-behaviour"];

export function parseLabels(text: string): Record<number, ReplayLabel> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new JudgeError(
        'The labels file is not JSON. Write one JSON object that maps each match\'s pull request number to "fix" or "new-behaviour".',
      );
    }
    throw error;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new JudgeError(
      'The labels file must be a JSON object that maps each pull request number to "fix" or "new-behaviour".',
    );
  }
  return Object.fromEntries(
    Object.entries(parsed).map(([pr, label]) => {
      if (typeof label !== "string" || !LABELS.includes(label)) {
        throw new JudgeError(
          `The labels file: pull request ${pr} has the label "${String(label)}"; use "fix" or "new-behaviour".`,
        );
      }
      return [pr, label as ReplayLabel];
    }),
  );
}

function labelsFor(
  labels: Readonly<Record<number, ReplayLabel>>,
  matches: readonly number[],
): Record<number, ReplayLabel> {
  const kept: Record<number, ReplayLabel> = {};
  for (const pr of matches) {
    const label = labels[pr];
    if (label !== undefined) {
      kept[pr] = label;
    }
  }
  return kept;
}

export async function replayRecord({
  merged,
  matchOf,
  labels,
  generatedAt,
  rule,
}: {
  merged: readonly MergedPr[];
  matchOf: (pr: number) => Promise<boolean>;
  labels: Readonly<Record<number, ReplayLabel>>;
  generatedAt: string;
  rule: string;
}): Promise<NoneReplayRecord> {
  const matches: number[] = [];
  try {
    for (const pr of merged) {
      if (await matchOf(pr.number)) {
        matches.push(pr.number);
      }
    }
  } catch (error) {
    if (error instanceof JudgeError) {
      throw new JudgeError(
        `${error.message} The replay recorded nothing; rerun \`${REPLAY_COMMAND} --labels <file>\`.`,
      );
    }
    throw error;
  }
  const reverted = revertedNumbers(merged);
  const input = { scanned: merged.length, matches, labels, reverted };
  const verdict = replayVerdict(input);
  return {
    generatedAt,
    rule,
    ...input,
    labels: labelsFor(labels, matches),
    ...verdict,
  };
}

export function recordPath(root: string): string {
  return `${root}/${NONE_REPLAY_RECORD}`;
}

export function writeNoneReplay(
  fs: FileSystem,
  root: string,
  record: NoneReplayRecord,
): Promise<void> {
  return fs.writeFile(recordPath(root), `${JSON.stringify(record, null, 2)}\n`);
}

const RESULTS: readonly string[] = ["pass", "widen", "fail"];

function isRecord(value: unknown): value is NoneReplayRecord {
  return (
    typeof value === "object" &&
    value !== null &&
    RESULTS.includes((value as { result?: unknown }).result as string) &&
    Array.isArray((value as { reasons?: unknown }).reasons) &&
    typeof (value as { rule?: unknown }).rule === "string"
  );
}

function isMissing(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "ENOENT"
  );
}

export async function noneReplayGate(
  fs: FileSystem,
  root: string,
): Promise<string | undefined> {
  const path = recordPath(root);
  const text = await fs.readFile(path).catch((error: unknown) => {
    if (isMissing(error)) {
      return undefined;
    }
    throw error;
  });
  if (text === undefined) {
    return `No replay of judge-pattern-none is recorded in ${NONE_REPLAY_RECORD}. Run \`${REPLAY_COMMAND}\` over the last ${REPLAY_WINDOW} merged pull requests with the challenger labels, then rerun this.`;
  }
  let record: unknown;
  try {
    record = JSON.parse(text);
  } catch {
    record = undefined;
  }
  if (!isRecord(record)) {
    return `The replay record ${NONE_REPLAY_RECORD} cannot be read. Rerun \`${REPLAY_COMMAND}\` to write it again.`;
  }
  if (record.rule !== (await noneRuleOf(fs, root))) {
    return `The none rule changed after the recorded replay of judge-pattern-none. Rerun \`${REPLAY_COMMAND}\` over the current rule, then rerun this.`;
  }
  return record.result === "pass"
    ? undefined
    : `The replay of judge-pattern-none recorded ${record.result}: ${record.reasons.join("; ")}. Keep the flag off, widen or fix the rule, then rerun \`${REPLAY_COMMAND}\`.`;
}
