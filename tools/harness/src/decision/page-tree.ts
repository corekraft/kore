import { PageError } from "./page-error.js";

export interface TreeEntry {
  readonly mode: string;
  readonly type: string;
  readonly sha: string;
  readonly name: string;
}

const LINE = /^(\d{6}) (\w+) ([0-9a-f]{40})\t(.+)$/;

export function parseTree(listing: string): TreeEntry[] {
  return listing
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => {
      const match = LINE.exec(line);
      if (match === null) {
        throw new PageError(
          `git printed a tree line this command cannot read: "${line}". Check the tree on owner-pages with \`git ls-tree origin/owner-pages\`, then rerun the same command; nothing was written.`,
        );
      }
      const [, mode = "", type = "", sha = "", name = ""] = match;
      return { mode, type, sha, name };
    });
}

const sortKey = (entry: TreeEntry): string =>
  entry.type === "tree" ? `${entry.name}/` : entry.name;

const byGitOrder = (a: TreeEntry, b: TreeEntry): number => {
  const left = sortKey(a);
  const right = sortKey(b);
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
};

export function renderTree(entries: readonly TreeEntry[]): string {
  return [...entries]
    .sort(byGitOrder)
    .map((entry) => `${entry.mode} ${entry.type} ${entry.sha}\t${entry.name}\n`)
    .join("");
}

export function withEntry(
  entries: readonly TreeEntry[],
  entry: TreeEntry,
): TreeEntry[] {
  return [...entries.filter((kept) => kept.name !== entry.name), entry];
}
