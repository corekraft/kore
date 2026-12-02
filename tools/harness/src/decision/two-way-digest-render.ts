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
  /** Why there is no evidence link, as the --json model carries it; undefined when there is a link or none was asked. */
  readonly evidenceReason?: string | undefined;
  readonly mark: DigestMark;
}

export interface DigestCount {
  readonly name: string;
  readonly count: number;
}

/** A rung a capability held and lost in the window, as the flow ladder reports it (plan 18, Step 1b). Never netted against a climb. */
export interface DigestFall {
  /** The day the rung was lost, as YYYY-MM-DD. */
  readonly date: string;
  readonly capability: string;
  /** The product the capability's falls sum under: its first listed product. */
  readonly product: string;
  /** The rung lost, as the ladder names it. */
  readonly rung: string;
}

/** The digest as data, for `--json` and for tests: every item and fall, not only the ones the text shows. */
export interface DigestModel {
  readonly since: string;
  readonly total: number;
  readonly defaulted: number;
  readonly unaskedMerged: number;
  readonly marked: number;
  readonly byProduct: readonly DigestCount[];
  readonly byPattern: readonly DigestCount[];
  /** Every fall of the window, oldest first, as the ladder reports them. */
  readonly falls: readonly DigestFall[];
  /** Every item in the order the text lists them, defaults and reverts first. */
  readonly items: readonly DigestItem[];
  /** How many items the text lists before the rest line. */
  readonly shown: number;
  /** The exact command that lists the whole window. */
  readonly command: string;
}

export interface TwoWayDigest {
  /** Counts first, then the falls, then the items, at most DIGEST_LINE_CAP lines. */
  readonly text: string;
  /** The same text inside a collapsed section, for the owner's inbox block. */
  readonly folded: string;
  readonly shorter: readonly string[];
  readonly model: DigestModel;
}

const NO_PRODUCT = "none";
const NO_FALLS = "No falls in this period.";
const NOTHING = "Nothing defaulted or merged unasked in this window.";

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

/** The line a fall is printed on: its day, capability, product and the rung it lost. */
function fallLineOf(fall: DigestFall): string {
  return `- ${fall.date} fall ${fall.capability} (product ${fall.product}): rung ${fall.rung} lost`;
}

/**
 * The digest of one window. Counts come first, then the falls, then the items: defaults and reverts
 * first, each overturn or revert marked on its line. A period with no falls says so in one line. The
 * falls and the items share the lines DIGEST_LINE_CAP leaves after the header and the counts; when they
 * would pass it, the text stops short and names the command that lists the rest. The model keeps all.
 */
export function renderTwoWayDigest(input: {
  readonly since: string;
  readonly items: readonly DigestItem[];
  readonly falls: readonly DigestFall[];
}): TwoWayDigest {
  const { since } = input;
  const items = [...input.items].sort(listingOrder);
  const defaulted = items.filter((item) => item.kind === "default").length;
  const unaskedMerged = items.length - defaulted;
  const marked = items.filter((item) => item.mark !== "none").length;
  const byProduct = tally(items.map((item) => item.product ?? NO_PRODUCT));
  const byPattern = tally(items.map((item) => item.pattern));
  const command = `node skills/bin/harness.mjs decision two-way-digest --since ${since}`;

  const countLines =
    items.length === 0
      ? [NOTHING]
      : [
          `By product: ${formatCounts(byProduct)}`,
          `By pattern: ${formatCounts(byPattern)}`,
        ];
  const fallLines =
    input.falls.length === 0 ? [NO_FALLS] : input.falls.map(fallLineOf);
  const sections = [...fallLines, ...items.map(lineOf)];
  const header = `Two-way digest since ${since}: total ${items.length}; defaulted ${defaulted}; unasked merged ${unaskedMerged}; overturned or reverted ${marked}`;
  // The header and the counts are never cut, so the falls and items share the rest of the cap.
  const room = DIGEST_LINE_CAP - 1 - countLines.length;
  const fits = sections.length <= room;
  const kept = fits ? sections.length : Math.max(0, room - 1);

  const textKeeping = (keep: number): string => {
    const lines = [header, ...countLines, ...sections.slice(0, keep)];
    if (keep < sections.length) {
      lines.push(
        `${sections.length - keep} more not shown; list them all with: ${command}`,
      );
    }
    return lines.join("\n");
  };
  const folded = (text: string): string =>
    `<details>\n<summary>Two-way digest since ${since}</summary>\n\n${text}\n\n</details>`;
  // The falls section is the first lines kept; the items are what remains of them.
  const shown = kept - Math.min(fallLines.length, kept);

  const text = textKeeping(kept);
  return {
    text,
    folded: folded(text),
    shorter: Array.from({ length: kept }, (_, index) =>
      folded(textKeeping(kept - 1 - index)),
    ),
    model: {
      since,
      total: items.length,
      defaulted,
      unaskedMerged,
      marked,
      byProduct,
      byPattern,
      falls: [...input.falls],
      items,
      shown,
      command,
    },
  };
}
