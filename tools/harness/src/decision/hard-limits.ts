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

const SENTENCE_MARK = /[.!?](?=\s+[A-Z])/g;

const SHORT_FORM_BEFORE_PERIOD = /(?<![A-Za-z])(?:e\.g|i\.e|vs|cf|etc)$/i;

const CAPITAL_WORD_BEFORE_PERIOD = /(?<![A-Za-z])[A-Z][A-Za-z]{0,2}$/;

function endsSentence(before: string, mark: string): boolean {
  if (mark !== ".") {
    return true;
  }

  return (
    !SHORT_FORM_BEFORE_PERIOD.test(before) &&
    !CAPITAL_WORD_BEFORE_PERIOD.test(before)
  );
}

function sentencesOf(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;

  for (const match of text.matchAll(SENTENCE_MARK)) {
    const end = match.index + 1;

    if (endsSentence(text.slice(0, match.index), match[0])) {
      sentences.push(text.slice(start, end));
      start = end;
    }
  }

  sentences.push(text.slice(start));

  return sentences;
}

function withoutTakenOutPhrases(text: string): string {
  return sentencesOf(text)
    .map((sentence) =>
      sentence.includes("?")
        ? sentence
        : sentence.replace(TAKEN_OUT_PHRASES, " "),
    )
    .join("");
}

export function hardLimit(text: string): string | undefined {
  const read = withoutTakenOutPhrases(text);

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
