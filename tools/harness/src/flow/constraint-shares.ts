// The send-back share and the host load the flow constraint prints beside the waits (plan 18, step 1; #2169): the flow report's own figures, read over the constraint's window. Pure: the events, the window, the as-of time and the cost settings come in; nothing is read.
import type { LedgerEvent } from "../ledger/index.js";
import type { CostOptions } from "./cost.js";
import {
  DEFAULT_HOST_DAYS,
  hostPressure,
  type HostPressure,
} from "./host-pressure.js";
import type { Span } from "./intervals.js";
import {
  mergedChangeSendBacks,
  type SendBacksPerMergedChange,
} from "./merged-send-backs.js";

/** The cost settings the send-back share reads its minimum merged changes from; the defaults for any it leaves out. */
export type ShareCost = Partial<CostOptions>;

/** The send-back share and the host load over one window, as the flow report reads them. */
export interface ConstraintShares {
  /** Send-backs per merged change over the window, with the trailing days before it (plan 18, send-back share). */
  sendBacksPerMergedChange: SendBacksPerMergedChange;
  /** Load and swap by live-session count from host-sample events, against the trailing days (plan 18, host load). */
  hostPressure: HostPressure;
}

/**
 * The send-back share and the host load over the window. The send-back figure reads its minimum
 * merged changes from the cost settings, the defaults when none are given; the host load reads the
 * report's trailing days before the window, or before as-of when the window has no start.
 */
export function constraintSharesOf(
  events: LedgerEvent[],
  window: Span,
  asOf: Date,
  cost?: ShareCost,
): ConstraintShares {
  return {
    sendBacksPerMergedChange: mergedChangeSendBacks(events, window, {
      asOf,
      ...(cost === undefined ? {} : { cost }),
    }),
    hostPressure: hostPressure(events, window, {
      trailingDays: DEFAULT_HOST_DAYS,
      asOf,
    }),
  };
}
