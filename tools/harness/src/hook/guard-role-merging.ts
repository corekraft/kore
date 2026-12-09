import { mergesPr, withSubstitutions } from "./guard-role-merge.js";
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
