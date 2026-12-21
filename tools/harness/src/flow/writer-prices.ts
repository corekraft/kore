export const PRICES_AS_OF = "2026-12-21";

export const PRICE_BASELINE = "claude-haiku-5-5";

export const PROMPT_STEP_TOKENS = 100_000;

export type PromptStep = "low" | "high";

export function promptStepOf(promptTokens: number): PromptStep {
  return promptTokens > PROMPT_STEP_TOKENS ? "high" : "low";
}

export interface Rates {
  inputPerMTok: number;
  cacheWrite5mPerMTok: number;
  cacheWrite1hPerMTok: number;
  cacheReadPerMTok: number;
  outputPerMTok: number;
}

export interface ModelPrice extends Rates {
  overStep?: Rates;
}

export const MODEL_PRICES: Readonly<Record<string, ModelPrice>> = {
  "claude-fable-5-2": {
    inputPerMTok: 8,
    cacheWrite5mPerMTok: 10,
    cacheWrite1hPerMTok: 16,
    cacheReadPerMTok: 0.2,
    outputPerMTok: 40,
  },
  "claude-opus-5-5": {
    inputPerMTok: 4,
    cacheWrite5mPerMTok: 5,
    cacheWrite1hPerMTok: 8,
    cacheReadPerMTok: 0.2,
    outputPerMTok: 20,
  },
  "claude-sonnet-5-6": {
    inputPerMTok: 2,
    cacheWrite5mPerMTok: 2.5,
    cacheWrite1hPerMTok: 4,
    cacheReadPerMTok: 0.1,
    outputPerMTok: 10,
  },
  "claude-sonnet-5-5": {
    inputPerMTok: 2,
    cacheWrite5mPerMTok: 2.5,
    cacheWrite1hPerMTok: 4,
    cacheReadPerMTok: 0.1,
    outputPerMTok: 10,
  },
  "claude-haiku-5-5": {
    inputPerMTok: 0.1,
    cacheWrite5mPerMTok: 0.125,
    cacheWrite1hPerMTok: 0.2,
    cacheReadPerMTok: 0.01,
    outputPerMTok: 0.5,
    overStep: {
      inputPerMTok: 0.5,
      cacheWrite5mPerMTok: 0.625,
      cacheWrite1hPerMTok: 1,
      cacheReadPerMTok: 0.05,
      outputPerMTok: 2.5,
    },
  },
};

export function priceWeight(model: string): number | undefined {
  const price = Object.hasOwn(MODEL_PRICES, model)
    ? MODEL_PRICES[model]
    : undefined;
  const base = MODEL_PRICES[PRICE_BASELINE];
  if (price === undefined || base === undefined) {
    return undefined;
  }
  return price.inputPerMTok / base.inputPerMTok;
}
