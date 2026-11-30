// The plan of a domain move: from the tree and the classification list to the git moves and file writes that move one domain's ADRs (#2315).
// ADR: 0193

import { posix } from "node:path";
import {
  CLASSIFICATION,
  PLATFORM,
  unclassifiedNumbers,
  type Classified,
} from "./classification.js";
import { AdrError, DECISIONS, DOMAINS } from "./layout.js";
import type { AdrFile } from "./lookup.js";
import { rewriteLinks } from "./move-links.js";
import { MOVED, renderMoved, type MovedAdr } from "./moved-list.js";

/** One tracked Markdown file: its repository path and its text. */
export interface MarkdownFile {
  path: string;
  text: string;
}

/** What a move reads: the domain, the classification list, every ADR file and every tracked Markdown file. */
export interface MoveTree {
  slug: string;
  list: readonly Classified[];
  adrs: readonly AdrFile[];
  markdown: readonly MarkdownFile[];
}

/** One `git mv`, between repository paths. */
export interface FileMove {
  from: string;
  to: string;
}

/** The git moves to run, then the files to write at their paths after the moves. */
export interface MovePlan {
  moves: FileMove[];
  writes: MarkdownFile[];
}

/** Refuses a tree whose ADRs the list does not all classify, before anything moves. */
function requireClassified(tree: MoveTree): void {
  const missing = unclassifiedNumbers(
    tree.list,
    tree.adrs.map((adr) => adr.number),
  );
  if (missing.length > 0) {
    throw new AdrError(
      `ADR ${missing.join(", ")} ${missing.length === 1 ? "has" : "have"} no entry in ${CLASSIFICATION}; add each number with its home domain or platform (write-adr skill), then rerun. Nothing was moved.`,
    );
  }
}

/** Each of the domain's ADRs: its old path in docs/decisions mapped to its path in the domain's folder. */
function domainPaths(tree: MoveTree, homes: ReadonlyMap<string, string>) {
  const folder = `${DOMAINS}/${tree.slug}/decisions`;
  const moved = new Map<string, string>();
  for (const adr of tree.adrs) {
    if (homes.get(adr.number) !== tree.slug) {
      continue;
    }
    const where = posix.dirname(adr.path);
    if (where !== DECISIONS && where !== folder) {
      throw new AdrError(
        `ADR ${adr.number} is in ${adr.path}, but ${CLASSIFICATION} sends it to ${tree.slug}; correct its home in the list or move it back to ${DECISIONS}, then rerun.`,
      );
    }
    const name = posix.basename(adr.path);
    moved.set(`${DECISIONS}/${name}`, `${folder}/${name}`);
  }
  return moved;
}

/** Every ADR in a domain folder once the moves are done, with its domain, for moved.md. */
function movedAdrs(
  tree: MoveTree,
  homes: ReadonlyMap<string, string>,
  moved: ReadonlyMap<string, string>,
): MovedAdr[] {
  return tree.adrs
    .map((adr) => ({
      number: adr.number,
      home: homes.get(adr.number) ?? "",
      path: moved.get(adr.path) ?? adr.path,
    }))
    .filter((adr) => adr.path.startsWith(`${DOMAINS}/`));
}

/**
 * The moves and writes that move one domain's ADRs: a `git mv` for each of its
 * ADRs still in docs/decisions, every tracked Markdown file with its links
 * rewritten (a moved ADR's links from its old folder), and moved.md listing
 * every ADR in a domain folder. Only files whose text changes are written, so a
 * second run over the moved tree plans nothing. Throws AdrError, before planning
 * anything, for the platform slug, an ADR the list does not classify, or a
 * domain's ADR found in another domain's folder. Pure.
 */
export function planMove(tree: MoveTree): MovePlan {
  if (tree.slug === PLATFORM) {
    throw new AdrError(
      `${PLATFORM} ADRs stay in ${DECISIONS}; pass a domain slug from ${DOMAINS}/context-map.md.`,
    );
  }
  requireClassified(tree);
  const homes = new Map(tree.list.map((entry) => [entry.number, entry.home]));
  const moved = domainPaths(tree, homes);
  const present = new Set(tree.adrs.map((adr) => adr.path));
  const moves = [...moved]
    .filter(([from]) => present.has(from))
    .map(([from, to]) => ({ from, to }));
  const writes: MarkdownFile[] = [];
  for (const file of tree.markdown) {
    if (file.path === MOVED) {
      continue;
    }
    const to = moved.get(file.path) ?? file.path;
    const text = rewriteLinks(file.text, { from: file.path, to, moved });
    if (text !== file.text) {
      writes.push({ path: to, text });
    }
  }
  const list = renderMoved(movedAdrs(tree, homes, moved));
  if (tree.markdown.find((file) => file.path === MOVED)?.text !== list) {
    writes.push({ path: MOVED, text: list });
  }
  writes.sort((a, b) => a.path.localeCompare(b.path));
  return { moves, writes };
}
