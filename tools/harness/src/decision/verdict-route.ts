import { parseBrief } from "./brief.js";
import { matchedParts } from "./matched-text.js";
import { matchedByParts } from "./matcher.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { checkRoute } from "./two-way-check.js";
import type { VerdictDoor } from "./verdict-input.js";

export interface VerdictRouteInput {
  readonly briefBody: string;
  readonly issue: number;
  readonly author: string;
  readonly verdicts: readonly string[];
  readonly charterOn?: boolean;
}

export function checkVerdictRoute(input: VerdictRouteInput): VerdictDoor {
  const brief = parseBrief(input.briefBody);
  const matched =
    "missing" in brief
      ? undefined
      : matchedByParts(
          matchedParts(input.briefBody, brief.brief, input.charterOn === true),
          input.charterOn,
        );
  const route = checkRoute({
    brief,
    matched,
    reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
    verdicts: input.verdicts,
    issue: input.issue,
    author: input.author,
    ...(input.charterOn === true ? { charterOn: true } : {}),
  });
  return route.route === "two-way" ||
    (input.charterOn === true && route.route === "advisor")
    ? "two-way"
    : "one-way";
}
