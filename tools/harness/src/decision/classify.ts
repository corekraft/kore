import type { DecisionRoute, DecisionRouteSignal } from "../ledger/index.js";
import { CATEGORY_NAME } from "./decision.js";
import { ADVISOR_FILES, matchedBy } from "./matcher.js";
import { RESERVED_CATEGORIES, reservedCategory } from "./reserved.js";

export interface ClassifyInput {
  readonly category: string;
  readonly question: string;
  readonly action: string;
}

export interface Classification {
  readonly route: DecisionRoute;
  readonly signal: DecisionRouteSignal;
}

function isReserved(category: string): boolean {
  return (
    RESERVED_CATEGORIES.some((entry) => entry.category === category) ||
    reservedCategory(category) !== undefined
  );
}

export function classify(input: ClassifyInput): Classification {
  if (
    !CATEGORY_NAME.test(input.category) ||
    input.question.trim() === "" ||
    input.action.trim() === ""
  ) {
    return { route: "owner", signal: "unclassifiable" };
  }
  if (isReserved(input.category)) {
    return { route: "owner", signal: "reserved-category" };
  }
  const matched = matchedBy(`${input.question}\n${input.action}`);
  if (matched === ADVISOR_FILES) {
    return { route: "owner", signal: "advisor-files" };
  }
  if (matched !== undefined) {
    return { route: "owner", signal: "matched" };
  }
  return { route: "advisor", signal: "agreed" };
}
