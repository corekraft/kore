import { weekOf } from "./ladder-climbs.js";
import { TWO_WAY_PATTERNS } from "./pr-wait.js";
import { revertedChanges, type MainCommit } from "./reverted-changes.js";

export interface MergedChange {
  number: number;
  mergedAt: Date;
  mergeCommit?: string | undefined;
  safetyPattern?: string | undefined;
}

export interface TwoWayWeek {
  week: string;
  merged: number;
  declared: number;
  reverted: number;
  declaredTwoWayShare: number | null;
}

export interface TwoWayDoorShare {
  revertsFrom: string;
  merged: number;
  declared: number;
  reverted: number;
  declaredTwoWayShare: number | null;
  weeks: TwoWayWeek[];
}

const TWO_WAY = new Set<string>(TWO_WAY_PATTERNS);

const isDeclared = (change: MergedChange): boolean =>
  change.safetyPattern !== undefined && TWO_WAY.has(change.safetyPattern);

export function twoWayDoorShare(
  changes: readonly MergedChange[],
  commits: readonly MainCommit[],
  revertsFrom: string,
): TwoWayDoorShare {
  const declared = changes.filter(isDeclared);
  const noneDeclared = declared.length === 0;
  const reverted = revertedChanges(
    declared.map((change) => ({
      number: change.number,
      mergedAt: change.mergedAt.toISOString(),
      mergeCommit: change.mergeCommit,
    })),
    [...commits],
  );
  const weeks = [
    ...new Set(changes.map((change) => weekOf(change.mergedAt.getTime()))),
  ]
    .sort()
    .map((week): TwoWayWeek => {
      const merged = changes.filter(
        (change) => weekOf(change.mergedAt.getTime()) === week,
      ).length;
      const declaredInWeek = declared.filter(
        (change) => weekOf(change.mergedAt.getTime()) === week,
      ).length;
      return {
        week,
        merged,
        declared: declaredInWeek,
        reverted: reverted.filter((change) => change.week === week).length,
        declaredTwoWayShare: noneDeclared ? null : declaredInWeek / merged,
      };
    });
  return {
    revertsFrom,
    merged: changes.length,
    declared: declared.length,
    reverted: reverted.length,
    declaredTwoWayShare: noneDeclared ? null : declared.length / changes.length,
    weeks,
  };
}
