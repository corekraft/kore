export interface HardLimit {
  readonly limit: string;
  readonly patterns: readonly RegExp[];
}

export const HARD_LIMITS: readonly HardLimit[] = [
  {
    limit: "spend",
    patterns: [
      /\b(spend(s|ing)?|billing|paid|subscriptions?|sign[- ]?ups?|sign(ing)? up)\b/i,
      /\b(buy(s|ing)?|purchasing|pay(s|ing)? for)\b|\bpurchase (a|an|the|more)\b/i,
      /\b(open|creat\w*|register\w*|close)\b[^.?!\n]*(?<!service )\baccounts?\b/i,
    ],
  },
  {
    limit: "charter",
    patterns: [
      /\b(owner|loop)('s)?[- ]charter\b|\badr[- ]?02(15|22)\b|02(15|22)-the-/i,
      /\bhard[- ]limits?\b|decision\/hard-limits/i,
      /\bhold all\b/i,
    ],
  },
];

const TAKEN_OUT_PHRASES =
  /(?<!\w)(?:asks for no paid service|while hold all stands|Under hold all,|when hold all began|start time of hold all)(?!\w)/g;

const PARAGRAPH_BREAK = /(\n[ \t\r]*\n)/;

function withoutTakenOutPhrases(text: string): string {
  return text
    .split(PARAGRAPH_BREAK)
    .map((paragraph) =>
      paragraph.includes("?")
        ? paragraph
        : paragraph.replace(TAKEN_OUT_PHRASES, " "),
    )
    .join("");
}

export interface HardLimitOptions {
  readonly isQuestion?: boolean;
}

export function hardLimit(
  text: string,
  options: HardLimitOptions = {},
): string | undefined {
  const read =
    options.isQuestion === true && !text.includes("?")
      ? text
      : withoutTakenOutPhrases(text);

  return HARD_LIMITS.find((entry) =>
    entry.patterns.some((pattern) => pattern.test(read)),
  )?.limit;
}

export function namesHardLimit(category: string): boolean {
  return (
    HARD_LIMITS.some((entry) => entry.limit === category) ||
    hardLimit(category) !== undefined
  );
}
