import { advisorTakesDoubt, DOUBT_ADVISOR_REASON } from "./doubt-to-advisor.js";
import { moneyScreenReason } from "./money-screen.js";
import {
  advisorTakesNoDefault,
  NO_DEFAULT_ADVISOR_REASON,
} from "./no-default-advisor.js";
import {
  challengerTextOf,
  checkRoute,
  countedModels,
  type Route,
  type RouteInput,
} from "./two-way-check.js";

export type { Carried } from "./verdict-carry.js";

export interface Challenger {
  readonly avoidModels: readonly string[];
}

export interface GatedRoute {
  readonly route: Route;
  readonly audited: Route;
  readonly reasons: readonly string[];
  readonly challenger?: Challenger;
}

export interface NoDefaultGate {
  readonly on: boolean;
  readonly text: string;
  readonly screened: string;
}

export interface DoubtGate {
  readonly on: boolean;
  readonly text: string;
  readonly screened: string;
}

const TWO_WAY_OFF =
  "decision-two-way-check is off, so a two-way door routes one-way until it is activated";

const NO_READABLE_MODEL =
  "no readable verdict names the first challenger's model, so read it from its comment";

function withChallengerText(input: RouteInput, screened: string): string {
  const said = challengerTextOf(input);
  return said.length === 0
    ? screened
    : [screened, ...said].join("\n").replace(/\s+/g, " ");
}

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
      screened: withChallengerText(input, gate.screened),
    })
  );
}

function doubtToAdvisor(input: RouteInput, gate: DoubtGate): boolean {
  const brief = input.brief;
  const readable = brief !== undefined && !("missing" in brief);
  return advisorTakesDoubt({
    on: gate.on,
    charterOn: input.charterOn === true,
    readable,
    category: readable ? brief.brief.category : "",
    text: gate.text,
    screened: withChallengerText(input, gate.screened),
  });
}

function doubtRoute(input: RouteInput, reasons: readonly string[]): GatedRoute {
  const models = countedModels(input);
  return {
    route: "advisor",
    audited: "advisor",
    reasons: [
      DOUBT_ADVISOR_REASON,
      ...reasons,
      ...(models.length === 0 ? [NO_READABLE_MODEL] : []),
    ],
    challenger: { avoidModels: models },
  };
}

export function decisionRoute(
  input: RouteInput,
  twoWayOn: boolean,
  noDefault?: NoDefaultGate,
  doubt?: DoubtGate,
): GatedRoute {
  const computed = checkRoute(input);
  if (
    doubt !== undefined &&
    computed.route === "one-way" &&
    doubtToAdvisor(input, doubt)
  ) {
    return doubtRoute(input, computed.reasons);
  }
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
  const screen = noDefault ?? doubt;
  const moneyHold =
    computed.route === "advisor" && screen !== undefined
      ? moneyScreenReason(withChallengerText(input, screen.screened))
      : undefined;
  if (moneyHold !== undefined) {
    return {
      route: "one-way",
      audited: "one-way",
      reasons: [...computed.reasons, moneyHold],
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
