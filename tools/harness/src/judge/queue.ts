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
  let rows: unknown;
  try {
    rows = JSON.parse(stdout);
  } catch {
    return undefined;
  }
  if (!Array.isArray(rows)) {
    return undefined;
  }
  const candidates: Candidate[] = [];
  for (const row of rows) {
    if (!isListedHead(row)) {
      return undefined;
    }
    candidates.push({ repo, number: row.number, head: row.headRefOid });
  }
  return candidates;
}

function isListedHead(
  row: unknown,
): row is { number: number; headRefOid: string } {
  return (
    typeof row === "object" &&
    row !== null &&
    "number" in row &&
    Number.isInteger(row.number) &&
    "headRefOid" in row &&
    typeof row.headRefOid === "string"
  );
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
