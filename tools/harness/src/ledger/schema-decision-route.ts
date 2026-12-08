import type { Kind } from "./schema-kinds.js";

const DECISION_ROUTED_KINDS: readonly Kind[] = ["decision.routed"];

export const DECISION_ROUTES = ["advisor", "owner"] as const;
export type DecisionRoute = (typeof DECISION_ROUTES)[number];

export const DECISION_ROUTE_SIGNALS = [
  "reserved-category",
  "matched",
  "advisor-files",
  "escalated",
  "unclassifiable",
  "money-screen",
  "agreed",
] as const;
export type DecisionRouteSignal = (typeof DECISION_ROUTE_SIGNALS)[number];

export interface DecisionRouteOrigin {
  route: DecisionRoute;
  signal: DecisionRouteSignal;
}

export const DECISION_ROUTE_RULES = [
  {
    field: "route",
    check: (v: unknown) => DECISION_ROUTES.includes(v as DecisionRoute),
    hint: `must be one of ${DECISION_ROUTES.join(", ")}`,
    kinds: DECISION_ROUTED_KINDS,
  },
  {
    field: "signal",
    check: (v: unknown) =>
      DECISION_ROUTE_SIGNALS.includes(v as DecisionRouteSignal),
    hint: `must be one of ${DECISION_ROUTE_SIGNALS.join(", ")}`,
    kinds: DECISION_ROUTED_KINDS,
  },
] as const;
