export const DIGEST_LINE_CAP = 50;

export type DigestKind = "default" | "unasked-merge";

export type DigestMark = "none" | "overturned" | "reverted";

export interface DigestItem {
  readonly kind: DigestKind;
  readonly subject: string;
  readonly title: string;
  readonly date: string;
  readonly pattern: string;
  readonly product: string | undefined;
  readonly evidence: string | undefined;
  readonly evidenceReason?: string | undefined;
  readonly mark: DigestMark;
}

export interface DigestCount {
  readonly name: string;
  readonly count: number;
}

export interface DigestFall {
  readonly date: string;
  readonly capability: string;
  readonly product: string;
  readonly rung: string;
}

export interface DigestModel {
  readonly since: string;
  readonly total: number;
  readonly defaulted: number;
  readonly unaskedMerged: number;
  readonly marked: number;
  readonly byProduct: readonly DigestCount[];
  readonly byPattern: readonly DigestCount[];
  readonly falls: readonly DigestFall[];
  readonly items: readonly DigestItem[];
  readonly shown: number;
  readonly command: string;
}

export interface TwoWayDigest {
  readonly text: string;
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

function byText(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

function tally(names: readonly string[]): DigestCount[] {
  const counts = new Map<string, number>();
  for (const name of names) {
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || byText(a.name, b.name));
}

function leadsTheDigest(item: DigestItem): boolean {
  return item.kind === "default" || item.mark !== "none";
}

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

function fallLineOf(fall: DigestFall): string {
  return `- ${fall.date} fall ${fall.capability} (product ${fall.product}): rung ${fall.rung} lost`;
}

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
