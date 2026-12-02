import {
  DECISION_ROUTE_SIGNALS,
  type DecisionRouteSignal,
  type LedgerEvent,
} from "../ledger/index.js";
import { time } from "./github-waits.js";
import { inWindow, type Span } from "./scope.js";

export type OwnerSignal = Exclude<DecisionRouteSignal, "agreed">;

const OWNER_SIGNALS = DECISION_ROUTE_SIGNALS.filter(
  (signal): signal is OwnerSignal => signal !== "agreed",
);

export interface OwnerRoutes {
  advisor: number;
  owner: number;
  bySignal: Record<OwnerSignal, number>;
}

export function ownerRoutes(events: LedgerEvent[], window: Span): OwnerRoutes {
  const routed = events.filter(
    (e) => e.kind === "decision.routed" && inWindow(window, time(e)),
  );
  const bySignal = Object.fromEntries(
    OWNER_SIGNALS.map((signal) => [signal, 0]),
  ) as Record<OwnerSignal, number>;
  let owner = 0;
  for (const event of routed) {
    if (event.route !== "owner" || event.signal === undefined) {
      continue;
    }
    owner += 1;
    if (event.signal !== "agreed") {
      bySignal[event.signal] += 1;
    }
  }
  return {
    advisor: routed.filter((e) => e.route === "advisor").length,
    owner,
    bySignal,
  };
}
