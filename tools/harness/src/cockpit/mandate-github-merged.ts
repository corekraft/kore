import type { PullPage } from "./mandate-pulls.js";

export interface MergedRead {
  qualifiers: string;
  pages: PullPage[];
  queue: Promise<void>;
  failed: boolean;
}

export function mergedReadOf(first: PullPage, qualifiers: string): MergedRead {
  return {
    qualifiers,
    pages: [first],
    queue: Promise.resolve(),
    failed: false,
  };
}

export function nextPageOnce(
  merged: MergedRead,
  after: string,
  readPage: (after: string) => Promise<PullPage | null>,
  learn: (pages: (PullPage | null)[]) => Promise<boolean>,
): Promise<boolean> {
  const seen = merged.pages.length;
  const read = merged.queue.then(async () => {
    if (merged.failed) {
      return false;
    }
    if (merged.pages.length > seen) {
      return true;
    }
    const next = await readPage(after);
    if (next === null || !(await learn([next]))) {
      merged.failed = true;
      return false;
    }
    merged.pages.push(next);
    return true;
  });
  merged.queue = read.then(
    () => undefined,
    () => undefined,
  );
  return read;
}
