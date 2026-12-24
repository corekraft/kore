import { RELEASE_BRANCH } from "./release-branch.ts";

export interface ReleasePullRequest {
  number: number;
  title: string;
  url: string;
  body: string;
  labels: { name: string }[];
}

export interface ReleasePullRequestsHost {
  openReleasePullRequests(): Promise<ReleasePullRequest[]>;
  updateBody(number: number, body: string): Promise<string>;
}

export class ReleaseClosingWordsError extends Error {}

const CLOSING_REFERENCE =
  /\b(close[sd]?|fix(?:e[sd]|es)?|resolve[sd]?)\b(:?[ \t]*)(?=(\[(?:[\w.-]+\/[\w.-]+)?#\d+\]\([^)\s]*\)|\[[^\]]*\]\(https?:\/\/[^)\s]*\/(?:issues|pull)\/\d+[^)\s]*\)|https?:\/\/[^\s)]*\/(?:issues|pull)\/\d+|[\w.-]+\/[\w.-]+#\d+|#\d+|GH-\d+))/gi;

const PENDING_LABEL = "autorelease: pending";

const NEXT_STEP =
  "Next step: re-run the release-please job of this workflow run, and do not merge the release pull request until that job is green.";

export function withoutClosingWords(body: string): string {
  return body.replace(
    CLOSING_REFERENCE,
    (_match, word: string, gap: string) =>
      `${word.charAt(0) === word.charAt(0).toUpperCase() ? "Refs" : "refs"}${gap}`,
  );
}

export function closingReferencesIn(body: string): string[] {
  return [...body.matchAll(CLOSING_REFERENCE)].map((match) =>
    match.slice(1, 4).join(""),
  );
}

export async function removeClosingWords(
  host: ReleasePullRequestsHost,
  releasePull?: number,
): Promise<ReleasePullRequest[]> {
  const listed = await attempt(
    host.openReleasePullRequests(),
    "Could not read the open release pull requests, so no closing word was removed",
  );
  const pulls = listed.filter((item) =>
    item.labels.some((label) => label.name === PENDING_LABEL),
  );
  if (
    releasePull !== undefined &&
    !pulls.some((item) => item.number === releasePull)
  ) {
    throw new ReleaseClosingWordsError(
      `Release-please wrote release pull request #${releasePull} in this run, but no open pull request on ${RELEASE_BRANCH} with the label "${PENDING_LABEL}" is #${releasePull}, so its closing words were not checked. Add the label "${PENDING_LABEL}" to pull request #${releasePull}. ${NEXT_STEP}`,
    );
  }
  const edited: ReleasePullRequest[] = [];
  for (const pull of pulls.filter(
    (item) => closingReferencesIn(item.body).length > 0,
  )) {
    const label = `[${pull.title}](${pull.url})`;
    const stored = await attempt(
      host.updateBody(pull.number, withoutClosingWords(pull.body)),
      `Could not remove the closing words from ${label}, so a merge would close the tickets it names`,
    );
    if (closingReferencesIn(stored).length > 0) {
      throw new ReleaseClosingWordsError(
        `GitHub stored the body of ${label} with a closing reference still in it, so a merge would close the tickets it names. ${NEXT_STEP}`,
      );
    }
    edited.push(pull);
  }
  return edited;
}

async function attempt<T>(work: Promise<T>, what: string): Promise<T> {
  return work.catch((cause: unknown) => {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new ReleaseClosingWordsError(
      `${what}. Cause: ${reason}. ${NEXT_STEP}`,
    );
  });
}

export function githubReleasePullRequests(
  repository: string,
  gh: (args: string[]) => Promise<string>,
): ReleasePullRequestsHost {
  return {
    async openReleasePullRequests() {
      const listed = await gh([
        "pr",
        "list",
        "--repo",
        repository,
        "--state",
        "open",
        "--head",
        RELEASE_BRANCH,
        "--json",
        "number,title,url,body,labels",
      ]);
      return JSON.parse(listed) as ReleasePullRequest[];
    },
    async updateBody(number, body) {
      const stored = await gh([
        "api",
        "--method",
        "PATCH",
        `repos/${repository}/pulls/${number}`,
        "-f",
        `body=${body}`,
      ]);
      return (JSON.parse(stored) as { body: string }).body;
    },
  };
}
