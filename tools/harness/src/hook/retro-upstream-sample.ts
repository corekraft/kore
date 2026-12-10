import type { Runner } from "../runtime/index.js";

export const SAMPLE_SIZE = 10;
export const WINDOW_DAYS = 14;
const WINDOW_MS = WINDOW_DAYS * 24 * 60 * 60 * 1000;
const PAGE = 100;
const FOLLOW_UP_TITLE = /^(?:revert\b|fix(?:\(|:|!|\s))/i;

export interface Judged {
  falsePositive: boolean;
  clean: boolean;
}

export type ReadFollowUps = (pr: number) => Promise<number[] | undefined>;

export function judgedOf(
  mergedAt: number,
  sendBacks: readonly number[],
  followUps: readonly number[] | undefined,
  now: number,
): Judged {
  const end = mergedAt + WINDOW_MS;
  const within = (at: number) => at > mergedAt && at <= end;
  const falsePositive =
    sendBacks.some(within) || (followUps?.some(within) ?? false);
  return {
    falsePositive,
    clean: !falsePositive && followUps !== undefined && now >= end,
  };
}

export function upstreamSample(judged: readonly Judged[]): {
  falsePositives: number;
  sample: string;
} {
  const falsePositives = judged.filter((j) => j.falsePositive).length;
  const clean = judged.filter((j) => j.clean).length;
  if (falsePositives > 0) {
    return {
      falsePositives,
      sample: `${falsePositives} false positive(s) among ${judged.length} would-pass pull requests that merged: the sample is not met`,
    };
  }
  if (clean < SAMPLE_SIZE) {
    return {
      falsePositives,
      sample: `too few: ${clean} of ${SAMPLE_SIZE} would-pass pull requests have a closed ${WINDOW_DAYS}-day window with no false positive`,
    };
  }
  return {
    falsePositives,
    sample: `sample met: ${clean} would-pass pull requests with zero false positives over a closed ${WINDOW_DAYS}-day window`,
  };
}

interface Row {
  number: number;
  title: string;
  body: string | null;
  mergedAt: string;
}

const isRow = (value: unknown): value is Row =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Row).number === "number" &&
  typeof (value as Row).title === "string" &&
  typeof (value as Row).mergedAt === "string";

function rowsOf(stdout: string): Row[] | undefined {
  let rows: unknown;
  try {
    rows = JSON.parse(stdout);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return undefined;
    }
    throw error;
  }
  return Array.isArray(rows) && rows.every(isRow) ? rows : undefined;
}

function followUpTimes(pr: number, rows: readonly Row[]): number[] {
  const named = new RegExp(`#${pr}(?!\\d)`);
  return rows
    .filter(
      (row) =>
        row.number !== pr &&
        FOLLOW_UP_TITLE.test(row.title) &&
        named.test(`${row.title}\n${row.body ?? ""}`),
    )
    .map((row) => Date.parse(row.mergedAt));
}

export function ghFollowUpReader(
  runner: Runner,
  cwd: string,
  note: (line: string) => void,
): ReadFollowUps {
  return async (pr) => {
    const done = await runner.run(
      "gh",
      [
        "pr",
        "list",
        "--state",
        "merged",
        "--search",
        `${pr} in:title,body`,
        "--limit",
        String(PAGE),
        "--json",
        "number,title,body,mergedAt",
      ],
      { cwd },
    );
    if (done.code !== 0) {
      note(
        `gh pr list failed for PR ${pr} (${done.stderr.trim()}); its would-pass warning is not counted clean. Check gh auth status, then rerun the scan.`,
      );
      return undefined;
    }
    const rows = rowsOf(done.stdout);
    if (rows === undefined) {
      note(
        `gh pr list printed output for PR ${pr} that is not a list of pull requests; its would-pass warning is not counted clean. Run gh pr list --state merged --search "${pr} in:title,body" --json number,title,body,mergedAt by hand and check its output.`,
      );
      return undefined;
    }
    if (rows.length >= PAGE) {
      note(
        `gh pr list filled its page of ${PAGE} for PR ${pr}, so later pull requests that name it are not read; its would-pass warning is not counted clean. Check by hand which revert or fix pull requests name PR ${pr}, then rerun the scan.`,
      );
      return undefined;
    }
    return followUpTimes(pr, rows);
  };
}
