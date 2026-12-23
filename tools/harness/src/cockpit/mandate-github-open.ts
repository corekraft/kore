import type { PullPage } from "./mandate-pulls.js";

const OPEN_PAGE_LIMIT = 5;
const OPEN_QUALIFIERS = "is:open sort:created-asc";

export type OpenStop = "unread" | "no-cursor" | "past-limit";

export async function openPagesOf(
  readPage: (
    qualifiers: string,
    after: string | null,
  ) => Promise<PullPage | null>,
): Promise<PullPage[] | OpenStop> {
  const pages: PullPage[] = [];
  let after: string | null = null;
  for (;;) {
    const page: PullPage | null = await readPage(OPEN_QUALIFIERS, after);
    if (page === null) {
      return "unread";
    }
    pages.push(page);
    if (!page.hasNextPage) {
      return pages;
    }
    if (page.endCursor === null) {
      return "no-cursor";
    }
    if (pages.length >= OPEN_PAGE_LIMIT) {
      return "past-limit";
    }
    after = page.endCursor;
  }
}
