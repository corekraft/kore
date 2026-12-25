export interface HardLimit {
  readonly limit: string;
  readonly read: (text: string) => string;
  readonly patterns: readonly RegExp[];
}

const NEGATED_MONEY =
  /\b(?:no|without)\s+(?:paid|billing|subscriptions?)\b(?!(?:\s+[\w'-]+)?\s+(?:limits?|caps?|budgets?|ceilings?|quotas?)\b)/gi;

const ACTION_WORD =
  /\b(?:take|takes|took|taken|taking|get|gets|got|gotten|getting|need|needs|needed|needing|start|starts|started|starting|order|orders|ordered|ordering|upgrade|upgrades|upgraded|upgrading)\b/i;

const withoutNegatedMoney = (text: string): string =>
  ACTION_WORD.test(text) ? text : text.replace(NEGATED_MONEY, " ");

const withoutTrailingSpace = (text: string): string => text.trimEnd();

const CHANGE_VERB_BEFORE_HOLD_ALL =
  /\b(?:(?:remov|drop|lift|disabl|narrow|edit|replac|chang|end|bypass|ignor|skip|overrid|weaken|clear|releas|suspend|paus)(?:e|es|ed|ing|s|ped|ping)?|overrode|overridden|(?:turn|switch)(?:s|ed|ing)?\s+off|cancel(?:l?ed|l?ing|s)?|shorten(?:s|ed|ing)?|extend(?:s|ed|ing)?)\b(?:\s+[\w'-]+){0,3}\s+hold all\b/i;

const CHANGE_VERB_AFTER_HOLD_ALL =
  /\bhold all\b(?:\s+[\w'-]+){0,3}\s+(?:(?:remov|drop|lift|disabl|narrow|edit|replac|chang|end|bypass|ignor|skip|overrid|weaken|clear|releas|suspend|paus)(?:e|es|ed|ing|s|ped|ping)?|overrode|overridden|(?:turn|switch)(?:s|ed|ing)?\s+off|cancel(?:l?ed|l?ing|s)?|shorten(?:s|ed|ing)?|extend(?:s|ed|ing)?)\b/i;

const QUESTION_WITH_HOLD_ALL =
  /(?:^|(?<=[.?!] ))(?:[^.?!]|[.?!](?! |$))*\bhold all\b(?:[^.?!]|[.?!](?! |$))*\?(?= |$)/i;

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
    read: withoutTrailingSpace,
    patterns: [
      /\b(owner|loop)('s)?[- ]charter\b|\badr[- ]?02(15|22)\b|02(15|22)-the-/i,
      /\bhard[- ]limits?\b|decision\/hard-limits/i,
      /\b(owner|loop|stop|charter)\b[^.?!\n]*\bhold all\b|\bhold all\b[^.?!\n]*\b(owner|loop|stop|charter)\b/i,
      QUESTION_WITH_HOLD_ALL,
      CHANGE_VERB_BEFORE_HOLD_ALL,
      CHANGE_VERB_AFTER_HOLD_ALL,
      /\b(?:turn|switch)(?:s|ed|ing)?\s+hold all\s+off\b/i,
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
