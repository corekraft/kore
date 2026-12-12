import type { Runner } from "../runtime/index.js";

export const SAMPLE_SIZE = 10;
export const WINDOW_DAYS = 14;
const WINDOW_MS = WINDOW_DAYS * 24 * 60 * 60 * 1000;
const PAGE = 1000;
const FOLLOW_UP_TITLE = /^(?:revert\b|fix(?:\(|:|!|\s))/i;

export interface Judged {
  falsePositive: boolean;
  clean: boolean;
  unread: boolean;
}

export type ReadFollowUps = (
  pr: number,
  mergedAt: number,
) => Promise<number[] | undefined>;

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
    unread: followUps === undefined,
  };
}

export function upstreamSample(judged: readonly Judged[]): {
  falsePositives: number;
  sample: string;
} {
  const falsePositives = judged.filter((j) => j.falsePositive).length;
  const unread = judged.filter((j) => j.unread).length;
  const clean = judged.filter((j) => j.clean).length;
  if (falsePositives > 0) {
    return {
      falsePositives,
      sample: `${falsePositives} false positive(s) among ${judged.length} would-pass pull requests that merged: the sample is not met`,
    };
  }
  if (unread > 0) {
    return {
      falsePositives,
      sample: `not met: ${unread} would-pass pull request(s) have follow-ups that could not be read, so none of them can be counted clean`,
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

const namesPr = (text: string, pr: number): boolean =>
  [...text.matchAll(/#(\d+)/g)].some((m) => Number(m[1]) === pr);

function followUpTimes(pr: number, rows: readonly Row[]): number[] {
  return rows
    .filter(
      (row) =>
        row.number !== pr &&
        FOLLOW_UP_TITLE.test(row.title) &&
        namesPr(`${row.title}\n${row.body ?? ""}`, pr),
    )
    .map((row) => Date.parse(row.mergedAt));
}

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

export function ghFollowUpReader(
  runner: Runner,
  cwd: string,
  note: (line: string) => void,
): ReadFollowUps {
  return async (pr, mergedAt) => {
    const search = `${pr} in:title,body merged:${dayOf(mergedAt)}..${dayOf(mergedAt + WINDOW_MS)}`;
    const done = await runner.run(
      "gh",
      [
        "pr",
        "list",
        "--state",
        "merged",
        "--search",
        search,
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
        `gh pr list printed output for PR ${pr} that is not a list of pull requests; its would-pass warning is not counted clean. Run gh pr list --state merged --search "${search}" --json number,title,body,mergedAt by hand and check its output.`,
      );
      return undefined;
    }
    if (rows.length >= PAGE) {
      note(
        `gh pr list filled its page of ${PAGE} for PR ${pr} in its 14-day window, so later pull requests that name it are not read; the sample is not met until the reader pages further. Add paging to ghFollowUpReader in tools/harness/src/hook/retro-upstream-sample.ts, then rerun the scan.`,
      );
      return undefined;
    }
    return followUpTimes(pr, rows);
  };
}
