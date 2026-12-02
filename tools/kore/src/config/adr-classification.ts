export const CLASSIFICATION = "docs/decisions/classification.yaml";

export const PLATFORM = "platform";

const TOKEN = /("(?:\\.|[^"\\])*")|,(\s*[}\]])/g;

export function adrHomes(text: string): Map<string, string> {
  let value: unknown;
  try {
    value = JSON.parse(
      text.replace(TOKEN, (match, str?: string, close?: string) => {
        return str ?? close ?? match;
      }),
    );
  } catch (error) {
    throw new Error(
      `${CLASSIFICATION} is not JSON-compatible YAML (${String(error)}); write it as one flow map, such as { "0001": { "home": "cli", "why": "..." } }`,
    );
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(
      `${CLASSIFICATION} must be one map from ADR number to entry, such as { "0001": { "home": "cli", "why": "..." } }`,
    );
  }
  const homes = new Map<string, string>();
  for (const [number, entry] of Object.entries(
    value as Record<string, unknown>,
  )) {
    const home = (entry as { home?: unknown } | null)?.home;
    if (typeof home !== "string") {
      throw new Error(
        `${CLASSIFICATION}: ADR ${number} has no home; give it { "home": "<domain slug or platform>", "why": "<one line>" }`,
      );
    }
    homes.set(number, home);
  }
  return homes;
}
