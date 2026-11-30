import { parseBrief } from "./brief.js";
import { matchedBy } from "./matcher.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { checkRoute } from "./two-way-check.js";
import type { VerdictDoor } from "./verdict-input.js";

// The route check run on a posted verdict (#2254): recordVerdictRoute runs it after the verdict posts
// and records decision.route-checked with the check's door beside the challenger's. The check is an
// audit here: the flag decides the route only in decisionRoute, which the default calls.

export interface VerdictRouteInput {
  /** The brief issue's body as GitHub holds it. */
  readonly briefBody: string;
  readonly issue: number;
  /** The session that wrote the brief. */
  readonly author: string;
  /** The raw bodies of the verdicts on record, the new one included. */
  readonly verdicts: readonly string[];
}

/**
 * The door the check gives the brief. The matcher reads the brief's question and recommendation, the
 * text a brief decides on; a brief that does not parse matches nothing, and the check routes it one-way.
 * Anything but two-way is one-way, so the audit fails closed.
 */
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
