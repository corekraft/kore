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

export type ShareCost = Partial<CostOptions>;

export interface ConstraintShares {
  sendBacksPerMergedChange: SendBacksPerMergedChange;
  hostPressure: HostPressure;
}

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
