// Whether an open decision routes two-way, for the decision answer's reading rules (#2259). It reads the brief
// the way the inbox does: the brief's matched category, the reserved list, the verdicts on its current digest
// and its writer, then hands them to decisionRoute with the two-way check flag. Pure: the caller reads the flag.
import { parseBrief } from "./brief.js";
import { matchedBy } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { decisionRoute } from "./two-way-route.js";

/** An open decision as the answer reads it: its issue number, its body and the bodies of its comments. */
export interface TwoWayInput {
  readonly issue: number;
  readonly body: string;
  readonly comments: readonly string[];
}

/**
 * Whether the decision routes two-way. An unreadable brief is one-way, as checkRoute routes it, so it never
 * reaches decisionRoute. Otherwise decisionRoute decides, and with the flag off it returns one-way for a
 * two-way door, so the flag alone decides whether a two-way door is two-way.
 */
export function twoWayOf(decision: TwoWayInput, twoWayOn: boolean): boolean {
  const parsed = parseBrief(decision.body);
  if (!("brief" in parsed)) {
    return false;
  }
  const { question, recommendation } = parsed.brief;
  const digest = briefDigest(decision.body);
  const verdicts = decision.comments.filter(
    (body) => parseVerdict(body)?.verdict.digest === digest,
  );
  const routed = decisionRoute(
    {
      brief: parsed,
      matched: matchedBy(`${question}\n${recommendation}`),
      reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
      verdicts,
      issue: decision.issue,
      author: parseWriterMarker(decision.body)?.session ?? "",
    },
    twoWayOn,
  );
  return routed.route === "two-way";
}
