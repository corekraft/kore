import { parseBrief } from "./brief.js";
import { matchedParts } from "./matched-text.js";
import { matchedByParts } from "./matcher.js";
import { briefDigest, parseVerdict, parseWriterMarker } from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { decisionRoute } from "./two-way-route.js";
import type { Carried } from "./verdict-carry.js";

export interface TwoWayInput {
  readonly issue: number;
  readonly body: string;
  readonly comments: readonly string[];
  readonly carried?: Carried | undefined;
}

export function twoWayOf(
  decision: TwoWayInput,
  twoWayOn: boolean,
  charterOn = false,
  unreadableOn = false,
): boolean {
  const parsed = parseBrief(decision.body);
  if (!("brief" in parsed)) {
    return false;
  }
  const digest = briefDigest(decision.body);
  const verdicts = decision.comments.filter(
    (body) => parseVerdict(body)?.verdict.digest === digest,
  );
  const routed = decisionRoute(
    {
      brief: parsed,
      matched: matchedByParts(
        matchedParts(decision.body, parsed.brief, charterOn),
        charterOn,
      ),
      reserved: RESERVED_CATEGORIES.map((entry) => entry.category),
      verdicts: decision.carried?.verdicts ?? verdicts,
      issue: decision.issue,
      author: parseWriterMarker(decision.body)?.session ?? "",
      ...(charterOn ? { charterOn } : {}),
      ...(unreadableOn
        ? {
            unreadableOn,
            comments: decision.comments,
            carriedUnreadable: decision.carried?.unreadable ?? [],
          }
        : {}),
      ...(decision.carried && { carriedFrom: decision.carried.from }),
    },
    twoWayOn,
  );
  return (
    routed.route === "two-way" || (charterOn && routed.route === "advisor")
  );
}
