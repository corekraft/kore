// The time to first live capability (plan 18, step 1b): the whole UTC days from 2026-11-28 to the first capability of the cross-domain product "ship an app from push to flag-on" to reach live, or the days so far while none has. Pure: each capability's first live moment comes in as a value (firstLiveAt reads it); nothing is read from GitHub, the ledger or the clock. The figure sets no target and judges nothing, so it has no pass or fail.

/** The product the figure counts: the cross-domain product "ship an app from push to flag-on". */
export const FIRST_LIVE_PRODUCT = "ship-an-app";

/** The day the count starts, in UTC: 2026-11-28, the day #2130 merged. */
export const FIRST_LIVE_FROM = "2026-11-28";

const DAY_MS = 86_400_000;

/** The UTC day a time falls on, as a whole number of days since the epoch. */
const dayOf = (time: number): number => Math.floor(time / DAY_MS);

const FROM_DAY = dayOf(Date.UTC(2026, 10, 28));

/** One capability as the figure reads it: its id, the products it serves, and when it first went live, undefined while it has not. */
export interface LiveCapability {
  id: string;
  products: readonly string[];
  liveAt: Date | undefined;
}

interface FirstLiveCommon {
  product: string;
  from: string;
  /** Whole UTC days from the start: to the first capability's live date once one is live, else to the as-of time. */
  days: number;
}

/** The figure once a capability of the product is live. */
export interface FirstLiveReached extends FirstLiveCommon {
  live: true;
  /** The first capability of the product to reach live. */
  capability: string;
  /** Its live date, as yyyy-mm-dd in UTC. */
  liveAt: string;
}

/** The figure while no capability of the product is live: the running count, still open. */
export interface FirstLiveOpen extends FirstLiveCommon {
  live: false;
  capability: null;
  liveAt: null;
}

export type FirstLive = FirstLiveReached | FirstLiveOpen;

/** The earliest live capability of the product that was live by the as-of time; a tie goes to the lower id, so the answer is stable. */
function firstOf(
  capabilities: readonly LiveCapability[],
  asOf: Date,
): { id: string; at: Date } | undefined {
  let first: { id: string; at: Date } | undefined;
  for (const capability of capabilities) {
    const at = capability.liveAt;
    if (
      at === undefined ||
      at.getTime() > asOf.getTime() ||
      !capability.products.includes(FIRST_LIVE_PRODUCT)
    ) {
      continue;
    }
    if (
      first === undefined ||
      at.getTime() < first.at.getTime() ||
      (at.getTime() === first.at.getTime() && capability.id < first.id)
    ) {
      first = { id: capability.id, at };
    }
  }
  return first;
}

/** The time to first live capability as of the time: the days from the start to the first live capability's live date, or the days so far, still open, while none is live. */
export function firstLiveOf(
  capabilities: readonly LiveCapability[],
  asOf: Date,
): FirstLive {
  const first = firstOf(capabilities, asOf);
  if (first === undefined) {
    return {
      product: FIRST_LIVE_PRODUCT,
      from: FIRST_LIVE_FROM,
      live: false,
      days: dayOf(asOf.getTime()) - FROM_DAY,
      capability: null,
      liveAt: null,
    };
  }
  return {
    product: FIRST_LIVE_PRODUCT,
    from: FIRST_LIVE_FROM,
    live: true,
    days: dayOf(first.at.getTime()) - FROM_DAY,
    capability: first.id,
    liveAt: first.at.toISOString().slice(0, 10),
  };
}
