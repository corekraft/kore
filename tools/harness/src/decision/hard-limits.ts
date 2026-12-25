export interface HardLimit {
  readonly limit: string;
  readonly read: (text: string) => string;
  readonly patterns: readonly RegExp[];
}

const NEGATED_MONEY = /\b(?:no|without)\s+(?:paid|billing|subscriptions?)\b/gi;

const withoutNegatedMoney = (text: string): string =>
  text.replace(NEGATED_MONEY, " ");

const asWritten = (text: string): string => text;

export const HARD_LIMITS: readonly HardLimit[] = [
  {
    limit: "spend",
    read: withoutNegatedMoney,
    patterns: [
      /\b(spend(s|ing)?|billing|paid|subscriptions?|sign[- ]?ups?|sign(ing)? up)\b/i,
      /\b(buy(s|ing)?|purchasing|pay(s|ing)? for)\b|\bpurchase (a|an|the|more)\b/i,
      /\b(open|creat\w*|register\w*|close)\b[^.?!\n]*(?<!service )\baccounts?\b/i,
    ],
  },
  {
    limit: "charter",
    read: asWritten,
    patterns: [
      /\b(owner|loop)('s)?[- ]charter\b|\badr[- ]?02(15|22)\b|02(15|22)-the-/i,
      /\bhard[- ]limits?\b|decision\/hard-limits/i,
      /\b(owner|loop|stop|charter)\b[^.?!\n]*\bhold all\b|\bhold all\b[^.?!\n]*\b(owner|loop|stop|charter)\b/i,
      /\b(?:remov|drop|lift|disabl|narrow|edit|replac|chang|end)(?:e|es|ed|ing|s|ped|ping)?\b(?:\s+[\w'-]+){0,3}\s+hold all\b/i,
    ],
  },
];

export function hardLimit(text: string): string | undefined {
  return HARD_LIMITS.find((entry) =>
    entry.patterns.some((pattern) => pattern.test(entry.read(text))),
  )?.limit;
}

export function namesHardLimit(category: string): boolean {
  return (
    HARD_LIMITS.some((entry) => entry.limit === category) ||
    hardLimit(category) !== undefined
  );
}
