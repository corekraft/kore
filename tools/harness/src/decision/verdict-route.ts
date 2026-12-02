import { parseBrief } from "./brief.js";
import { matchedBy } from "./matcher.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { checkRoute } from "./two-way-check.js";
import type { VerdictDoor } from "./verdict-input.js";

export interface VerdictRouteInput {
  readonly briefBody: string;
  readonly issue: number;
  readonly author: string;
  readonly verdicts: readonly string[];
}

export function checkVerdictRoute(input: VerdictRouteInput): VerdictDoor {
  const brief = parseBrief(input.briefBody);
  const matched =
    "missing" in brief
      ? undefined
      : matchedBy(`${brief.brief.question}\n${brief.brief.recommendation}`);
  const route = checkRoute({
    brief,
    matched,
    reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
    verdicts: input.verdicts,
    issue: input.issue,
    author: input.author,
  });
  return route.route === "two-way" ? "two-way" : "one-way";
}
