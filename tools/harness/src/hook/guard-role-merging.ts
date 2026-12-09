import {
  mergesPr,
  runsJudgeTool,
  withSubstitutions,
} from "./guard-role-merge.js";
import { HARNESS } from "./guard-role-writes.js";
import { pushesByTracking, pushesToMain } from "./guard-role-push.js";
import { takesRoute, takesWriterRoute } from "./guard-role-routes.js";

export const mergingSegment = (
  shell: string,
  root: string,
): readonly string[] | undefined =>
  withSubstitutions(shell).find(
    (segment) =>
      mergesPr(segment) ||
      pushesToMain(segment) ||
      takesRoute(segment) ||
      takesWriterRoute(segment) ||
      pushesByTracking(segment, root),
  );

export const judgingSegment = (
  segments: readonly (readonly string[])[],
): readonly string[] | undefined =>
  segments.find((segment) => runsJudgeTool(segment, HARNESS));
