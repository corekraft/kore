// The share of merged changes that merged as two-way doors, by week of merge (#2187). A change is a two-way door when its pull request body declares one of TWO_WAY_PATTERNS. That is a declaration, never a checker's verdict, so the figure is named as declared. A two-way door that a commit on main reverts counts against its merge week. Pure: the merged changes and the commits on main come in; nothing is read from GitHub, git, the ledger or the clock.
import { weekOf } from "./ladder-climbs.js";
import { TWO_WAY_PATTERNS } from "./pr-wait.js";
import { revertedChanges, type MainCommit } from "./reverted-changes.js";

/** One merged change, with the safety pattern its body declares as the judge reads it. */
export interface MergedChange {
  number: number;
  /** When the change merged. */
  mergedAt: Date;
  /** The full sha of the commit the merge put on main; a revert names it. */
  mergeCommit?: string | undefined;
  /** The safety pattern its body declares; undefined when it declares none, or one the judge refuses. */
  safetyPattern?: string | undefined;
}

/** The changes that merged in one week, and how many of them declared a two-way door and were reverted. */
export interface TwoWayWeek {
  /** The Monday, in UTC, that starts the week, as yyyy-mm-dd. */
  week: string;
  merged: number;
  declared: number;
  reverted: number;
  /** The declared share of the week's merges; null while no merged change declares a two-way door. */
  declaredTwoWayShare: number | null;
}

/** The declared two-way door share over every merge, with each week that had a merge. */
export interface TwoWayDoorShare {
  /** The day main's commits are read from: a revert that landed before it is not counted. */
  revertsFrom: string;
  merged: number;
  declared: number;
  reverted: number;
  /** The declared share of every merge; null while no merged change declares a two-way door. */
  declaredTwoWayShare: number | null;
  /** The weeks that had a merge, oldest first. */
  weeks: TwoWayWeek[];
}

const TWO_WAY = new Set<string>(TWO_WAY_PATTERNS);

/** Whether a change's body declares one of the two-way patterns. */
const isDeclared = (change: MergedChange): boolean =>
  change.safetyPattern !== undefined && TWO_WAY.has(change.safetyPattern);

/**
 * The declared two-way door share over the merged changes, each week's share and its reverted two-way doors. A revert counts
 * against the week its pull request merged in, however late it lands, and a two-way door reverted twice counts once.
 */
export function twoWayDoorShare(
  changes: readonly MergedChange[],
  commits: readonly MainCommit[],
  revertsFrom: string,
): TwoWayDoorShare {
  const declared = changes.filter(isDeclared);
  // While no merged change declares a two-way door, the share is null rather than zero: nothing is measured yet.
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
