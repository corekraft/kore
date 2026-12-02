export const FIRST_LIVE_PRODUCT = "ship-an-app";

export const FIRST_LIVE_START = new Date("2026-11-29T00:17:34Z");

const DAY_MS = 86_400_000;

const daysSinceStart = (time: Date): number =>
  Math.max(
    0,
    Math.floor((time.getTime() - FIRST_LIVE_START.getTime()) / DAY_MS),
  );

export interface LiveCapability {
  id: string;
  products: readonly string[];
  liveAt: Date | undefined;
}

interface FirstLiveCommon {
  product: string;
  from: string;
  days: number;
}

export interface FirstLiveReached extends FirstLiveCommon {
  live: true;
  capability: string;
  liveAt: string;
}

export interface FirstLiveOpen extends FirstLiveCommon {
  live: false;
  capability: null;
  liveAt: null;
}

export type FirstLive = FirstLiveReached | FirstLiveOpen;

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

export function firstLiveOf(
  capabilities: readonly LiveCapability[],
  asOf: Date,
): FirstLive {
  const first = firstOf(capabilities, asOf);
  if (first === undefined) {
    return {
      product: FIRST_LIVE_PRODUCT,
      from: FIRST_LIVE_START.toISOString(),
      live: false,
      days: daysSinceStart(asOf),
      capability: null,
      liveAt: null,
    };
  }
  return {
    product: FIRST_LIVE_PRODUCT,
    from: FIRST_LIVE_START.toISOString(),
    live: true,
    days: daysSinceStart(first.at),
    capability: first.id,
    liveAt: first.at.toISOString().slice(0, 10),
  };
}
