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
      /\bowner\b[^.?!\n]*\bhold all\b|\bhold all\b[^.?!\n]*\bowner\b/i,
    ],
  },
];

const NEGATED_WORD = /\b(?:no|not|never|without|nothing)\s+[\w-]+\s+/gi;

export function hardLimit(text: string): string | undefined {
  const affirmed = text.replace(NEGATED_WORD, " ");
  return HARD_LIMITS.find((entry) =>
    entry.patterns.some((pattern) => pattern.test(affirmed)),
  )?.limit;
}

export function namesHardLimit(category: string): boolean {
  return (
    HARD_LIMITS.some((entry) => entry.limit === category) ||
    hardLimit(category) !== undefined
  );
}
