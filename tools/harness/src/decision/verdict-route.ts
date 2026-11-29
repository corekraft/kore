import { parseBrief } from "./brief.js";
import { DecisionError } from "./decision.js";
import { matchedBy } from "./matcher.js";
import { parseWriterMarker } from "./markers.js";
import { RESERVED_CATEGORIES } from "./reserved.js";
import { checkRoute } from "./two-way-check.js";
import type { VerdictDoor } from "./verdict-input.js";
import {
  resumeCommand,
  type IssueComment,
  type RecordedPort,
} from "./verdict-ports.js";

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
  /** Reads the comments on the brief issue, which hold the verdicts on record. */
  readonly comments: (issue: number) => Promise<readonly IssueComment[]>;
  /** Whether the ledger already holds the event of this kind for this issue, session and digest. */
  readonly recorded: RecordedPort;
  /** Records decision.route-checked: the check's door beside the challenger's, under the challenger's session and digest. */
  readonly recordRoute: (event: {
    number: number;
    checkDoor: VerdictDoor;
    challengerDoor: VerdictDoor;
    session: string;
    digest: string;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

/** The verdict just posted: its brief issue, its comment's URL, the challenger's door, session and the brief digest. */
export interface PostedRoute {
  readonly issue: number;
  readonly url: string;
  readonly door: VerdictDoor;
  readonly session: string;
  readonly digest: string;
}

/**
 * Checks the brief once the verdict is on record, and records decision.route-checked beside the
 * challenger's door. A route already recorded for this verdict is left as it is, so a rerun records it once.
 * The check cannot run when the brief names no writer marker or cannot be read; the refusal then names the
 * command that resumes it. When the event is not recorded, the refusal gives the verdict's URL and that command.
 */
export async function recordVerdictRoute(
  ports: RoutePorts,
  posted: PostedRoute,
): Promise<void> {
  if (
    await ports.recorded(
      "decision.route-checked",
      posted.issue,
      posted.session,
      posted.digest,
    )
  ) {
    return;
  }
  let checkDoor: VerdictDoor;
  try {
    checkDoor = await checkedDoor(ports, posted.issue);
  } catch (error) {
    if (error instanceof DecisionError) {
      throw new DecisionError(
        `The verdict was posted at ${posted.url}, but its route could not be checked, so decision.route-checked was not recorded. Fix the cause, then rerun ${resumeCommand(posted.issue)} with the same verdict on stdin: it posts nothing and records only the route. Cause: ${error.message}`,
      );
    }
    throw error;
  }
  const recorded = await ports.recordRoute({
    number: posted.issue,
    checkDoor,
    challengerDoor: posted.door,
    session: posted.session,
    digest: posted.digest,
  });
  if (!recorded.ok) {
    throw new DecisionError(
      `The verdict was posted at ${posted.url}, but its route check was not recorded: ${recorded.message} Rerun ${resumeCommand(posted.issue)} with the same verdict on stdin: it posts nothing and records only the route.`,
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
  const comments = await ports.comments(issue);
  return checkVerdictRoute({
    briefBody,
    issue,
    author: author.session,
    verdicts: comments.map((comment) => comment.body),
  });
}
