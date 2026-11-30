// ADR: 0193 (the classification list)

/** The classification list's path from the repository root (ADR 0193). */
export const CLASSIFICATION = "docs/decisions/classification.yaml";

/** The home of an ADR that stays at the root, in docs/decisions. */
export const PLATFORM = "platform";

/** A string literal, kept whole, or a comma that sits directly before a closing brace or bracket. */
const TOKEN = /("(?:\\.|[^"\\])*")|,(\s*[}\]])/g;

/**
 * Each ADR number's home in the classification list, in list order. The list
 * is one flow map that Prettier may end with trailing commas, so the commas
 * before a closing brace or bracket are dropped, outside string literals, and
 * the rest parses as JSON. Pure: the caller reads the file.
 */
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
