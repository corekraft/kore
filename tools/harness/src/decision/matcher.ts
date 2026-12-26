import { SECRET_PATH } from "../hook/index.js";
import { HARD_LIMITS, hardLimit } from "./hard-limits.js";
import { RESERVED_CATEGORIES, reservedCategory } from "./reserved.js";

export const ADVISOR_FILES = "advisor-files";

export const SECRET_PATH_RULE = "secret-path";

const ADVISOR_OWN_FILES =
  /\bdecision\/[\w.-]+|\bagents\/advisor\b|\bdecision-commands\b/;

export interface MatchParts {
  readonly question: string;
  readonly other: readonly string[];
}

export function matchedBy(
  text: string,
  isQuestion: boolean,
  charterOn = false,
): string | undefined {
  if (!charterOn && ADVISOR_OWN_FILES.test(text)) {
    return ADVISOR_FILES;
  }
  if (SECRET_PATH.test(text)) {
    return SECRET_PATH_RULE;
  }
  return charterOn ? hardLimit(text, isQuestion) : reservedCategory(text);
}

export function matchedByParts(
  parts: MatchParts,
  charterOn = false,
): string | undefined {
  const question = matchedBy(parts.question, true, charterOn);
  const hits = [
    question,
    ...parts.other.map((text) => matchedBy(text, false, charterOn)),
  ];
  if (hits.includes(ADVISOR_FILES)) {
    return ADVISOR_FILES;
  }
  if (hits.includes(SECRET_PATH_RULE)) {
    return SECRET_PATH_RULE;
  }
  const order = charterOn
    ? HARD_LIMITS.map((entry) => entry.limit)
    : RESERVED_CATEGORIES.map((entry) => entry.category);
  return hits
    .filter((hit): hit is string => hit !== undefined)
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))[0];
}
