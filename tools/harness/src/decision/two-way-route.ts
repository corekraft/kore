import { checkRoute, type Route, type RouteInput } from "./two-way-check.js";

// The two-way check's route gated by decision-two-way-check (#2254): the inbox and the default take it. It is kept
// apart from checkRoute, so its spec mocks the check and asserts only what the flag does to its route.

/**
 * The route a decision takes once the two-way check flag is read (#2254). With the flag on the check's
 * route stands. With it off a two-way door routes one-way, so path b stays closed, and the check's route
 * is returned only as `audited`; one-way and advisor routes are the same either way.
 */
export interface GatedRoute {
  /** The route the decision takes. */
  readonly route: Route;
  /** The check's own route, recorded either way so the audit can compare it with the challengers'. */
  readonly audited: Route;
  readonly reasons: readonly string[];
}

/** The reason a two-way door routes one-way while the flag is off. */
const TWO_WAY_OFF =
  "decision-two-way-check is off, so a two-way door routes one-way until it is activated";

/** The route the inbox and the default take: the check's own route, gated by the flag. */
export function decisionRoute(
  input: RouteInput,
  twoWayOn: boolean,
): GatedRoute {
  const computed = checkRoute(input);
  if (twoWayOn || computed.route !== "two-way") {
    return {
      route: computed.route,
      audited: computed.route,
      reasons: computed.reasons,
    };
  }
  return {
    route: "one-way",
    audited: "two-way",
    reasons: [...computed.reasons, TWO_WAY_OFF],
  };
}
