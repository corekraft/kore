import type { DecisionRoute, DecisionRouteSignal } from "../ledger/index.js";
import { CATEGORY_NAME } from "./decision.js";
import { namesHardLimit } from "./hard-limits.js";
import { ADVISOR_FILES, matchedByParts } from "./matcher.js";
import { RESERVED_CATEGORIES, reservedCategory } from "./reserved.js";

export interface ClassifyInput {
  readonly category: string;
  readonly question: string;
  readonly action: string;
  readonly charterOn?: boolean;
}

export interface Classification {
  readonly route: DecisionRoute;
  readonly signal: DecisionRouteSignal;
}

function isReserved(category: string, charterOn: boolean): boolean {
  if (charterOn) {
    return namesHardLimit(category);
  }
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
  const charterOn = input.charterOn === true;
  if (isReserved(input.category, charterOn)) {
    return { route: "owner", signal: "reserved-category" };
  }
  const matched = matchedByParts(
    { question: input.question, other: [input.action] },
    charterOn,
  );
  if (matched === ADVISOR_FILES) {
    return { route: "owner", signal: "advisor-files" };
  }
  if (matched !== undefined) {
    return { route: "owner", signal: "matched" };
  }
  return { route: "advisor", signal: "agreed" };
}
