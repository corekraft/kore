export interface WritingSpend {
  tokens: number;
  dollars: number;
  unpriced: string[];
}

export const NO_SPEND: WritingSpend = { tokens: 0, dollars: 0, unpriced: [] };

export function addSpend(a: WritingSpend, b: WritingSpend): WritingSpend {
  return {
    tokens: a.tokens + b.tokens,
    dollars: a.dollars + b.dollars,
    unpriced: [...new Set([...a.unpriced, ...b.unpriced])].sort(),
  };
}
