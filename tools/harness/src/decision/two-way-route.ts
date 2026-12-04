import { checkRoute, type Route, type RouteInput } from "./two-way-check.js";

export type { Carried } from "./verdict-carry.js";

export interface GatedRoute {
  readonly route: Route;
  readonly audited: Route;
  readonly reasons: readonly string[];
}

const TWO_WAY_OFF =
  "decision-two-way-check is off, so a two-way door routes one-way until it is activated";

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
