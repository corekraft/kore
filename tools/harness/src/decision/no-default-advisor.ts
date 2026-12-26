import { joinedText } from "./matched-text.js";
import { matchedByParts, type MatchParts } from "./matcher.js";
import { moneyScreenHolds } from "./money-screen.js";
import { RESERVED_CATEGORIES, reservedCategory } from "./reserved.js";

export const NO_DEFAULT_ADVISOR_REASON =
  "the brief names no default and touches no hard limit, secret path or owner-reserved category, so the advisor decides it";

export const MONEY_ONLY_ADVISOR_REASON =
  "the brief names no money and no charter file, so the advisor decides it with a second challenger on a model other than the first's";

const CHARTER_FILES =
  /\bdecision\/reserved\b|\breserved\.ts\b|\bhard-limits\.ts\b|\breserved list\b|\bjudge\/charter[\w.-]*|\bcharter[- ](gate|paths?|files?|guard)\b|\bloop-merge-charter-guard\b|\b02(?:15|22)\b/i;

const TWO_WAY_CATEGORIES: readonly string[] = ["product-scope", "architecture"];

export interface KeepInput {
  readonly category: string;
  readonly parts: MatchParts;
  readonly screened: string;
  readonly moneyOnly?: boolean;
  readonly zeroCostOn?: boolean;
}

export interface NoDefaultRouting extends KeepInput {
  readonly on: boolean;
  readonly noDefault: boolean;
}

export function advisorTakesNoDefault(input: NoDefaultRouting): boolean {
  if (!input.on || !input.noDefault) {
    return false;
  }
  return !ownerKeeps(input);
}

export function ownerKeeps(input: KeepInput): boolean {
  return input.moneyOnly === true
    ? keepsMoneyAndCharter(input)
    : keepsReserved(input);
}

export function releasedByMoneyOnly(input: KeepInput): boolean {
  return (
    input.moneyOnly === true &&
    keepsReserved(input) &&
    !keepsMoneyAndCharter(input)
  );
}

function namesExternalOrSpend(text: string): boolean {
  const entry = RESERVED_CATEGORIES.find(
    ({ category }) => category === "external-and-spend",
  );
  return entry === undefined || entry.pattern.test(text);
}

function keepsMoneyAndCharter({
  parts,
  screened,
  zeroCostOn,
}: KeepInput): boolean {
  const text = joinedText(parts);
  return (
    matchedByParts(parts, true) !== undefined ||
    namesExternalOrSpend(text) ||
    CHARTER_FILES.test(text) ||
    moneyScreenHolds(screened, zeroCostOn === true)
  );
}

function keepsReserved(input: KeepInput): boolean {
  if (input.category === "other-reserved") {
    return true;
  }
  if (matchedByParts(input.parts, true) !== undefined) {
    return true;
  }
  const reserved = reservedCategory(joinedText(input.parts));
  if (reserved !== undefined && !TWO_WAY_CATEGORIES.includes(reserved)) {
    return true;
  }
  return moneyScreenHolds(input.screened, input.zeroCostOn === true);
}
