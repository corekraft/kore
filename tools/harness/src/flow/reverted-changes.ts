export interface MergedPull {
  number: number;
  mergedAt: string;
  mergeCommit?: string | undefined;
}

export interface MainCommit {
  sha: string;
  at: string;
  message: string;
}

export interface RevertedChange {
  number: number;
  week: string;
  revertedBy: string;
}

const REVERTS_SHA = /\bThis reverts commit ([0-9a-f]{7,40})\b/g;
const REVERT_SUBJECT = /^Revert "(.+)"(?: \(#\d+\))?$/;
const TITLE_NUMBER = /\(#(\d+)\)$/;

function revertedShas(message: string): string[] {
  return [...message.matchAll(REVERTS_SHA)]
    .map((match) => match[1])
    .filter((sha): sha is string => sha !== undefined);
}

function revertedNumber(message: string): number | undefined {
  const subject = (message.split("\n")[0] ?? "").trim();
  const quoted = REVERT_SUBJECT.exec(subject)?.[1];
  if (quoted === undefined || quoted.startsWith('Revert "')) {
    return undefined;
  }
  const number = TITLE_NUMBER.exec(quoted)?.[1];
  return number === undefined ? undefined : Number(number);
}

function reverts(commit: MainCommit, pull: MergedPull): boolean {
  const merged = pull.mergeCommit?.toLowerCase();
  if (
    merged !== undefined &&
    revertedShas(commit.message).some((sha) => merged.startsWith(sha))
  ) {
    return true;
  }
  return revertedNumber(commit.message) === pull.number;
}

function weekOf(iso: string): string {
  const at = new Date(Date.parse(iso));
  const sinceMonday = (at.getUTCDay() + 6) % 7;
  const monday = Date.UTC(
    at.getUTCFullYear(),
    at.getUTCMonth(),
    at.getUTCDate() - sinceMonday,
  );
  return new Date(monday).toISOString().slice(0, 10);
}

export function revertedChanges(
  pulls: MergedPull[],
  commits: MainCommit[],
): RevertedChange[] {
  const landed = [...commits].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at),
  );
  const out: RevertedChange[] = [];
  for (const pull of [...pulls].sort(
    (a, b) => Date.parse(a.mergedAt) - Date.parse(b.mergedAt),
  )) {
    const revert = landed.find(
      (commit) =>
        Date.parse(commit.at) >= Date.parse(pull.mergedAt) &&
        reverts(commit, pull),
    );
    if (revert !== undefined) {
      out.push({
        number: pull.number,
        week: weekOf(pull.mergedAt),
        revertedBy: revert.sha,
      });
    }
  }
  return out;
}
