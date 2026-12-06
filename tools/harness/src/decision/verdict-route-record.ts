import { DecisionError } from "./decision.js";
import { parseWriterMarker } from "./markers.js";
import type { VerdictDoor } from "./verdict-input.js";
import {
  resumeCommand,
  type IssueComment,
  type RecordedPort,
} from "./verdict-ports.js";
import { checkVerdictRoute } from "./verdict-route.js";

export interface RoutePorts {
  readonly charterOn?: () => Promise<boolean>;
  readonly brief: (issue: number) => Promise<string>;
  readonly comments: (issue: number) => Promise<readonly IssueComment[]>;
  readonly recorded: RecordedPort;
  readonly recordRoute: (event: {
    number: number;
    checkDoor: VerdictDoor;
    challengerDoor: VerdictDoor;
    session: string;
    digest: string;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export interface PostedRoute {
  readonly issue: number;
  readonly url: string;
  readonly door: VerdictDoor;
  readonly session: string;
  readonly digest: string;
}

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
  const charterOn = (await ports.charterOn?.()) === true;
  return checkVerdictRoute({
    ...(charterOn ? { charterOn } : {}),
    briefBody,
    issue,
    author: author.session,
    verdicts: comments.map((comment) => comment.body),
  });
}
