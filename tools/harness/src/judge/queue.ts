export const QUEUE_FLAG = "judge-queue";
export const JUDGE_LABEL = "judge-ready";
export const JUDGE_HOST = "kore-judge";
export const JUDGE_REPOSITORY = "corekraft/kore";
export const QUEUE_REPOSITORIES = [JUDGE_REPOSITORY, "corekraft/undercurrent"];

export interface Candidate {
  readonly repo: string;
  readonly number: number;
  readonly head: string;
}

export const judgeBrief = (pr: number): string =>
  `Judge pull request ${pr} with the judge role's checks.`;

export function parseCandidates(
  repo: string,
  stdout: string,
): Candidate[] | undefined {
  try {
    const rows: { number?: unknown; headRefOid?: unknown }[] =
      JSON.parse(stdout);
    if (
      !Array.isArray(rows) ||
      !rows.every(
        (row) =>
          Number.isInteger(row.number) && typeof row.headRefOid === "string",
      )
    ) {
      return undefined;
    }
    return rows.map((row) => ({
      repo,
      number: row.number as number,
      head: row.headRefOid as string,
    }));
  } catch {
    return undefined;
  }
}

export const headKey = (c: Candidate): string =>
  `${c.repo}#${c.number}@${c.head}`;

export const nextCandidate = (
  candidates: readonly Candidate[],
  judged: ReadonlySet<string>,
): Candidate | undefined =>
  candidates.find(
    (c) => c.repo === JUDGE_REPOSITORY && !judged.has(headKey(c)),
  );

export const judgedLine = (c: Candidate): string => `${headKey(c)}\n`;

export const parseJudged = (text: string): Set<string> =>
  new Set(text.split("\n").filter((line) => line !== ""));
