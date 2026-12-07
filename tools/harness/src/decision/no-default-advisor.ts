import { matchedBy } from "./matcher.js";
import { moneyScreenHolds } from "./money-screen.js";
import { reservedCategory } from "./reserved.js";

export const NO_DEFAULT_ADVISOR_REASON =
  "the brief names no default and touches no hard limit, secret path or owner-reserved category, so the advisor decides it";

const TWO_WAY_CATEGORIES: readonly string[] = ["product-scope", "architecture"];

export interface NoDefaultRouting {
  readonly on: boolean;
  readonly category: string;
  readonly noDefault: boolean;
  readonly text: string;
  readonly screened: string;
}

export function advisorTakesNoDefault(input: NoDefaultRouting): boolean {
  if (!input.on || !input.noDefault) {
    return false;
  }
  return !ownerKeeps(input);
}

export function ownerKeeps(input: {
  readonly category: string;
  readonly text: string;
  readonly screened: string;
}): boolean {
  if (input.category === "other-reserved") {
    return true;
  }
  if (matchedBy(input.text, true) !== undefined) {
    return true;
  }
  const reserved = reservedCategory(input.text);
  if (reserved !== undefined && !TWO_WAY_CATEGORIES.includes(reserved)) {
    return true;
  }
  return moneyScreenHolds(input.screened);
}
