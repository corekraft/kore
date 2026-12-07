import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

export const NONE_REPLAY_RECORD = ".kore/judge/none-replay.json";
export const REPLAY_COMMAND = "harness judge replay-none";
export const REPLAY_WINDOW = 300;
export const REPLAY_MIN_MATCHES = 3;

export type ReplayLabel = "fix" | "new-behaviour";
export type ReplayResult = "pass" | "widen" | "fail";

export interface ReplayInput {
  scanned: number;
  matches: readonly number[];
  labels: Readonly<Record<number, ReplayLabel>>;
  reverted: readonly number[];
}

export interface ReplayVerdict {
  result: ReplayResult;
  reasons: string[];
}

export interface NoneReplayRecord extends ReplayInput {
  generatedAt: string;
  result: ReplayResult;
  reasons: string[];
}

function failures({ matches, labels, reverted }: ReplayInput): string[] {
  const unread = matches.flatMap((pr) => {
    const label = labels[pr];
    if (label === undefined) {
      return [
        `pull request ${pr} has no challenger label, so no one has read it`,
      ];
    }
    return label === "new-behaviour"
      ? [`pull request ${pr} adds new behaviour`]
      : [];
  });
  const undone = matches
    .filter((pr) => reverted.includes(pr))
    .map((pr) => `pull request ${pr} was undone by a revert`);
  return [...unread, ...undone];
}

function widenings({ scanned, matches }: ReplayInput): string[] {
  return [
    ...(scanned < REPLAY_WINDOW
      ? [
          `only ${scanned} merged pull requests were read; the window is ${REPLAY_WINDOW}, so widen the range`,
        ]
      : []),
    ...(matches.length < REPLAY_MIN_MATCHES
      ? [
          `only ${matches.length} matches; the rule needs ${REPLAY_MIN_MATCHES}, so widen the range`,
        ]
      : []),
  ];
}

export function replayVerdict(input: ReplayInput): ReplayVerdict {
  const fails = failures(input);
  const widens = widenings(input);
  const reasons = [...fails, ...widens];
  if (fails.length > 0) {
    return { result: "fail", reasons };
  }
  return widens.length > 0
    ? { result: "widen", reasons }
    : { result: "pass", reasons: [] };
}

const REVERT = /^Revert "(.*)"$/;

export function revertedTitles(titles: readonly string[]): Set<string> {
  return new Set(
    titles.flatMap((title) => {
      const original = REVERT.exec(title)?.[1];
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
  } catch {
    parsed = undefined;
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

export function revertedNumbers(merged: readonly MergedPr[]): number[] {
  const undone = revertedTitles(merged.map((pr) => pr.title));
  return merged.filter((pr) => undone.has(pr.title)).map((pr) => pr.number);
}

const LABELS: readonly string[] = ["fix", "new-behaviour"];

export function parseLabels(text: string): Record<number, ReplayLabel> {
  const parsed: unknown = JSON.parse(text);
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
}: {
  merged: readonly MergedPr[];
  matchOf: (pr: number) => Promise<boolean>;
  labels: Readonly<Record<number, ReplayLabel>>;
  generatedAt: string;
}): Promise<NoneReplayRecord> {
  const matches: number[] = [];
  for (const pr of merged) {
    if (await matchOf(pr.number)) {
      matches.push(pr.number);
    }
  }
  const reverted = revertedNumbers(merged);
  const input = { scanned: merged.length, matches, labels, reverted };
  const verdict = replayVerdict(input);
  return {
    generatedAt,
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
    Array.isArray((value as { reasons?: unknown }).reasons)
  );
}

export async function noneReplayGate(
  fs: FileSystem,
  root: string,
): Promise<string | undefined> {
  const path = recordPath(root);
  const text = await fs.readFile(path).catch(() => undefined);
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
  return record.result === "pass"
    ? undefined
    : `The replay of judge-pattern-none recorded ${record.result}: ${record.reasons.join("; ")}. Keep the flag off, widen or fix the rule, then rerun \`${REPLAY_COMMAND}\`.`;
}
