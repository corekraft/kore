// Reverted pull requests (plan 18, measure): a merged pull request is reverted when a commit on main
// reverts it, however late, and that revert counts against the week the pull request merged in.
// Pure: the merged pull requests and the commits on main come in; nothing is read from git or GitHub.

/** A merged pull request: when it merged, and the commit that landed it on main. */
export interface MergedPull {
  number: number;
  /** When the pull request merged, as an ISO time. */
  mergedAt: string;
  /** The full sha of the commit the merge put on main; absent when none is recorded. */
  mergeCommit?: string | undefined;
}

/** A commit on main: its sha, when it landed, and its full message (subject first). */
export interface MainCommit {
  sha: string;
  /** When the commit landed on main, as an ISO time. */
  at: string;
  message: string;
}

/** A pull request a merged commit reverted. */
export interface RevertedChange {
  number: number;
  /** The Monday, in UTC, that starts the week the pull request merged in, as YYYY-MM-DD. */
  week: string;
  /** The sha of the earliest commit on main that reverted it. */
  revertedBy: string;
}

/** `This reverts commit <sha>` in a body, as `git revert` and GitHub's revert button write it. */
const REVERTS_SHA = /\bThis reverts commit ([0-9a-f]{7,40})\b/g;
/** A revert's subject: `Revert "<title>"`, with the revert pull request's `(#n)` after it when squashed. */
const REVERT_SUBJECT = /^Revert "(.+)"(?: \(#\d+\))?$/;
/** A pull request's number, at the end of a squash-merged title: `feat: thing (#12)`. */
const TITLE_NUMBER = /\(#(\d+)\)$/;

/** The shas a commit's body names as reverted. */
function revertedShas(message: string): string[] {
  return [...message.matchAll(REVERTS_SHA)]
    .map((match) => match[1])
    .filter((sha): sha is string => sha !== undefined);
}

/**
 * The number of the pull request a commit's subject reverts, when the subject
 * is a revert of a title that ends in `(#n)`. A revert of a revert re-applies
 * the change, so it reverts nothing.
 */
function revertedNumber(message: string): number | undefined {
  const subject = (message.split("\n")[0] ?? "").trim();
  const quoted = REVERT_SUBJECT.exec(subject)?.[1];
  if (quoted === undefined || quoted.startsWith('Revert "')) {
    return undefined;
  }
  const number = TITLE_NUMBER.exec(quoted)?.[1];
  return number === undefined ? undefined : Number(number);
}

/** Whether a commit reverts a merged pull request: by the sha it names, or by the title it quotes. */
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

/** The Monday, in UTC, that starts the week a time falls in, as YYYY-MM-DD. */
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

/**
 * The merged pull requests that a commit on main reverts, each once, earliest
 * merge first. A commit reverts a pull request when its body says `This
 * reverts commit <sha>` for that pull request's merge commit, or its subject is
 * `Revert "<title> (#n)"` for that pull request. A commit that only mentions a
 * pull request reverts nothing, and a revert that lands before the pull request
 * merged does not count. A pull request reverted more than once lists once, by
 * its earliest revert. Each change counts against the week the pull request
 * merged in.
 */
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
