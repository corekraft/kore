import { PageError } from "./page-error.js";
import { LIVE_RUN_ISSUES, type Finding } from "./page-shape.js";

export type IssueRead =
  { readonly state: string; readonly url: string } | { readonly error: string };

const FIX = "Link the open issue that schedules the live run.";

async function problemOf(
  url: string,
  number: string,
  pageIssue: string,
  read: (number: string) => Promise<IssueRead>,
): Promise<string | undefined> {
  if (number === pageIssue) {
    return `#${number} is the issue of this page. ${FIX}`;
  }
  const found = await read(number);
  if ("error" in found) {
    return `cannot read issue #${number}: ${found.error}. Link an open issue that exists, and check \`gh auth status\`.`;
  }
  if (found.url !== url) {
    return `#${number} is a pull request, not an issue. ${FIX}`;
  }
  return found.state === "OPEN"
    ? undefined
    : `#${number} is ${found.state.toLowerCase()}, not open. ${FIX}`;
}

export async function refuseUnscheduledRuns(
  research: readonly Finding[],
  pageIssue: string,
  read: (number: string) => Promise<IssueRead>,
): Promise<void> {
  for (const [i, { settledBy }] of research.entries()) {
    if (settledBy === undefined) {
      continue;
    }
    const number = settledBy.url.slice(LIVE_RUN_ISSUES.length);
    const problem = await problemOf(settledBy.url, number, pageIssue, read);
    if (problem !== undefined) {
      throw new PageError(
        `research[${i}].settledBy.url: ${problem} Nothing was written.`,
      );
    }
  }
}
