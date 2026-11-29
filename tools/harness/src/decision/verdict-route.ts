import { parseBrief } from "./brief.js";
import { DecisionError } from "./decision.js";
import { matchedBy } from "./matcher.js";
import { parseWriterMarker } from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { checkRoute } from "./two-way-check.js";
import type { VerdictDoor } from "./verdict-input.js";

// The route check run on a posted verdict (#2254): decision post verdict runs it after the verdict posts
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

/** The ports the route record reaches GitHub and the ledger through. */
export interface RoutePorts {
  /** Reads the brief issue's body as GitHub holds it. */
  readonly brief: (issue: number) => Promise<string>;
  /** Reads the bodies of the comments on the brief issue, which hold the verdicts on record. */
  readonly verdicts: (issue: number) => Promise<readonly string[]>;
  /** Records decision.route-checked: the check's door beside the challenger's. */
  readonly recordRoute: (event: {
    number: number;
    checkDoor: VerdictDoor;
    challengerDoor: VerdictDoor;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

/** The verdict just posted: its brief issue, its comment's URL and the challenger's door. */
export interface PostedRoute {
  readonly issue: number;
  readonly url: string;
  readonly door: VerdictDoor;
}

/**
 * Checks the brief once the verdict is on record, and records decision.route-checked beside the
 * challenger's door. The check cannot run when the brief names no writer marker or cannot be read; the
 * refusal then says the verdict stands and must not be posted again, since its command would post a second
 * one. When the event is not recorded, the refusal gives the verdict's URL and says the same.
 */
export async function recordVerdictRoute(
  ports: RoutePorts,
  posted: PostedRoute,
): Promise<void> {
  let checkDoor: VerdictDoor;
  try {
    checkDoor = await checkedDoor(ports, posted.issue);
  } catch (error) {
    if (error instanceof DecisionError) {
      throw new DecisionError(
        `The verdict was posted at ${posted.url}, but its route could not be checked, so decision.route-checked was not recorded. Do not post the verdict again: rerunning this command would post a second one. Cause: ${error.message}`,
      );
    }
    throw error;
  }
  const recorded = await ports.recordRoute({
    number: posted.issue,
    checkDoor,
    challengerDoor: posted.door,
  });
  if (!recorded.ok) {
    throw new DecisionError(
      `The verdict was posted at ${posted.url}, but its route check was not recorded: ${recorded.message} Do not post it again.`,
    );
  }
}

/** The door the check gives the brief, with the verdicts on record; refused when the brief names no writer marker. */
async function checkedDoor(
  ports: RoutePorts,
  issue: number,
): Promise<VerdictDoor> {
  const briefBody = await ports.brief(issue);
  const author = parseWriterMarker(briefBody);
  if (author === undefined) {
    throw new DecisionError(
      `Brief #${issue} carries no writer marker naming its author, so its route cannot be checked. Only a brief filed with \`harness decision post brief\` carries one.`,
    );
  }
  return checkVerdictRoute({
    briefBody,
    issue,
    author: author.session,
    verdicts: await ports.verdicts(issue),
  });
}
