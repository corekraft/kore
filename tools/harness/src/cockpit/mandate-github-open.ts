import type { PullPage } from "./mandate-pulls.js";

const OPEN_PAGE_LIMIT = 5;
const OPEN_QUALIFIERS = "is:open sort:created-asc";

export interface OpenReadContext {
  repo: string;
  pullPage: (
    qualifiers: string,
    what: string,
    after: string | null,
  ) => Promise<PullPage | null>;
  warn: (line: string) => void;
}

export async function openPagesOf(
  context: OpenReadContext,
): Promise<PullPage[] | null> {
  const what = `The open pull requests of ${context.repo}`;
  const pages: PullPage[] = [];
  let after: string | null = null;
  for (;;) {
    const page: PullPage | null = await context.pullPage(
      OPEN_QUALIFIERS,
      what,
      after,
    );
    if (page === null) {
      return null;
    }
    pages.push(page);
    if (!page.hasNextPage) {
      return pages;
    }
    if (page.endCursor === null) {
      context.warn(
        `${what} could not be counted: GitHub reported a next page without an end cursor, so the reader cannot read it. Run the command again. If it repeats, check the query in tools/harness/src/cockpit/mandate-github-open.ts.`,
      );
      return null;
    }
    if (pages.length >= OPEN_PAGE_LIMIT) {
      context.warn(
        `${what} run past five pages of 100, so their counts are unknown. The reader stops at five pages to keep within the GitHub rate limit. Close open pull requests, or change the page cap in tools/harness/src/cockpit/mandate-github-open.ts after a rate-limit check, then run the command again.`,
      );
      return null;
    }
    after = page.endCursor;
  }
}
