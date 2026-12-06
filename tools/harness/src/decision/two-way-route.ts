import {
  advisorTakesNoDefault,
  NO_DEFAULT_ADVISOR_REASON,
} from "./no-default-advisor.js";
import { checkRoute, type Route, type RouteInput } from "./two-way-check.js";

export type { Carried } from "./verdict-carry.js";

export interface GatedRoute {
  readonly route: Route;
  readonly audited: Route;
  readonly reasons: readonly string[];
}

export interface NoDefaultGate {
  readonly on: boolean;
  readonly text: string;
}

const TWO_WAY_OFF =
  "decision-two-way-check is off, so a two-way door routes one-way until it is activated";

function noDefaultToAdvisor(input: RouteInput, gate: NoDefaultGate): boolean {
  const brief = input.brief;
  return (
    brief !== undefined &&
    !("missing" in brief) &&
    advisorTakesNoDefault({
      on: gate.on,
      category: brief.brief.category,
      noDefault: brief.brief.default.kind === "none",
      text: gate.text,
    })
  );
}

export function decisionRoute(
  input: RouteInput,
  twoWayOn: boolean,
  noDefault?: NoDefaultGate,
): GatedRoute {
  const computed = checkRoute(input);
  if (
    noDefault !== undefined &&
    computed.route === "one-way" &&
    noDefaultToAdvisor(input, noDefault)
  ) {
    return {
      route: "advisor",
      audited: "advisor",
      reasons: [NO_DEFAULT_ADVISOR_REASON],
    };
  }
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
