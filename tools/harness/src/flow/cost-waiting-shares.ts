import { shareOf, summaryOf } from "./cost-waiting-support.js";
import type { LevelShare, ShareReading } from "./cost-waiting-shares-types.js";

export interface ShareUnit {
  plan: number;
  unweighted: string[];
  spanSeconds?: number | null;
  basis?: string;
}

const modelsOf = (units: { unweighted: string[] }[]): string[] => [
  ...new Set(units.flatMap((unit) => unit.unweighted)),
];

export function readingOf(
  label: string,
  unit: ShareUnit,
  { ceiling }: { ceiling: number | undefined },
): ShareReading {
  if (unit.unweighted.length > 0) {
    return {
      label,
      status: "insufficient weights",
      models: modelsOf([unit]).sort(),
    };
  }
  return {
    label,
    status: "measured",
    share: shareOf(unit.plan, ceiling),
    ...(unit.spanSeconds === undefined
      ? {}
      : { spanSeconds: unit.spanSeconds }),
    ...(unit.basis === undefined ? {} : { basis: unit.basis }),
  };
}

export function levelOf(
  label: string,
  units: ShareUnit[],
  { ceiling, minimum }: { ceiling: number | undefined; minimum: number },
): LevelShare {
  const base = { label, units: units.length, needed: minimum };
  const unweighted = modelsOf(units).sort();
  if (unweighted.length > 0) {
    return { ...base, status: "insufficient weights", models: unweighted };
  }
  if (units.length < minimum) {
    return { ...base, status: "insufficient" };
  }
  const plans = summaryOf(units.map((unit) => unit.plan));
  return {
    ...base,
    status: "measured",
    total: shareOf(plans.total, ceiling),
    median: plans.median === null ? null : shareOf(plans.median, ceiling),
    p90: plans.p90 === null ? null : shareOf(plans.p90, ceiling),
  };
}
