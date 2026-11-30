/**
 * The two-way digest (plan 18, ADR 0191): what defaulted or merged without an owner approval in
 * one window, rendered as counts first and then at most DIGEST_LINE_CAP lines. Pure: it takes
 * typed items and returns text; it reads no ledger, no GitHub and no clock.
 */

/** The most lines the digest text holds, counts and the rest line included. */
export const DIGEST_LINE_CAP = 50;

/** A two-way decision that took its default on silence, or a pull request merged without approval. */
export type DigestKind = "default" | "unasked-merge";

/** A later overturn of the decision or a revert of the pull request, marked on the item's line. */
export type DigestMark = "none" | "overturned" | "reverted";

export interface DigestItem {
  readonly kind: DigestKind;
  /** The decision's issue (`#2264`) or the pull request (`PR #2362`). */
  readonly subject: string;
  readonly title: string;
  /** The day the default took effect or the pull request merged, as YYYY-MM-DD. */
  readonly date: string;
  /** The declared safety pattern, shown as the author declared it. */
  readonly pattern: string;
  /** The product the item belongs to; undefined when none. */
  readonly product: string | undefined;
  /** The evidence link; undefined when none was recorded. */
  readonly evidence: string | undefined;
  readonly mark: DigestMark;
}

export interface DigestCount {
  readonly name: string;
  readonly count: number;
}

/** The digest as data, for `--json` and for tests: every item, not only the ones the text shows. */
export interface DigestModel {
  readonly since: string;
  readonly total: number;
  readonly defaulted: number;
  readonly unaskedMerged: number;
  readonly marked: number;
  readonly byProduct: readonly DigestCount[];
  readonly byPattern: readonly DigestCount[];
  /** Every item in the order the text lists them, defaults and reverts first. */
  readonly items: readonly DigestItem[];
  /** How many items the text lists before the rest line. */
  readonly shown: number;
  /** The exact command that lists the whole window. */
  readonly command: string;
}

export interface TwoWayDigest {
  /** Counts first, then the items, at most DIGEST_LINE_CAP lines. */
  readonly text: string;
  /** The same text inside a collapsed section, for the owner's inbox block. */
  readonly folded: string;
  readonly model: DigestModel;
}

const NO_PRODUCT = "none";

const MARK_WORD: Record<DigestMark, string> = {
  none: "",
  overturned: "OVERTURNED ",
  reverted: "REVERTED ",
};

const KIND_WORD: Record<DigestKind, string> = {
  default: "defaulted",
  "unasked-merge": "unasked merge",
};

/** A plain text order that reads the same on every machine. */
function byText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

/** Each name with its count, largest count first and then by name. */
function tally(names: readonly string[]): DigestCount[] {
  const counts = new Map<string, number>();
  for (const name of names) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || byText(a.name, b.name));
}

/** A default, or any item an overturn or a revert marked: these lead the digest. */
function leadsTheDigest(item: DigestItem): boolean {
  return item.kind === "default" || item.mark !== "none";
}

/** Leading items first, then newest first, then by subject. */
function listingOrder(a: DigestItem, b: DigestItem): number {
  return (
    Number(leadsTheDigest(b)) - Number(leadsTheDigest(a)) ||
    byText(b.date, a.date) ||
    byText(a.subject, b.subject)
  );
}

function lineOf(item: DigestItem): string {
  const product = item.product ?? NO_PRODUCT;
  const evidence = item.evidence ?? "none recorded";
  return `- ${MARK_WORD[item.mark]}${item.date} ${KIND_WORD[item.kind]} ${item.subject}: ${item.title}; pattern ${item.pattern}; product ${product}; evidence ${evidence}`;
}

function formatCounts(counts: readonly DigestCount[]): string {
  return counts.map((count) => `${count.name} ${count.count}`).join(", ");
}

/**
 * The digest of one window. Counts come first, then the items: defaults and reverts first, each
 * overturn or revert marked on its line. When the items would pass DIGEST_LINE_CAP, the text stops
 * short and names the command that lists the rest; the model keeps every item.
 */
export function renderTwoWayDigest(input: {
  readonly since: string;
  readonly items: readonly DigestItem[];
}): TwoWayDigest {
  const { since } = input;
  const items = [...input.items].sort(listingOrder);
  const defaulted = items.filter((item) => item.kind === "default").length;
  const unaskedMerged = items.length - defaulted;
  const marked = items.filter((item) => item.mark !== "none").length;
  const byProduct = tally(items.map((item) => item.product ?? NO_PRODUCT));
  const byPattern = tally(items.map((item) => item.pattern));
  const command = `node skills/bin/harness.mjs decision two-way-digest --since ${since}`;

  const lines = [
    `Two-way digest since ${since}: total ${items.length}; defaulted ${defaulted}; unasked merged ${unaskedMerged}; overturned or reverted ${marked}`,
  ];
  let shown = 0;
  if (items.length === 0) {
    lines.push("Nothing defaulted or merged unasked in this window.");
  } else {
    lines.push(
      `By product: ${formatCounts(byProduct)}`,
      `By pattern: ${formatCounts(byPattern)}`,
    );
    const room = DIGEST_LINE_CAP - lines.length;
    const fits = items.length <= room;
    shown = fits ? items.length : room - 1;
    lines.push(...items.slice(0, shown).map(lineOf));
    if (!fits) {
      lines.push(
        `${items.length - shown} more not shown; list them all with: ${command}`,
      );
    }
  }

  const text = lines.join("\n");
  return {
    text,
    folded: `<details>\n<summary>Two-way digest since ${since}</summary>\n\n${text}\n\n</details>`,
    model: {
      since,
      total: items.length,
      defaulted,
      unaskedMerged,
      marked,
      byProduct,
      byPattern,
      items,
      shown,
      command,
    },
  };
}
