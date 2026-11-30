// The text of the two-way door share in `flow ladder` (#2187): the overall figure with its counts, each week's declared count of its merges, or the line that no merged change declares a two-way door yet. Pure: the share comes in; it reads nothing. Kept beside the command so that file stays within the line budget.
import type { TwoWayDoorShare, TwoWayWeek } from "../flow/index.js";

/** The heading names the basis of the figure, so a declared share is never read as a checked verdict. */
const heading = (revertsFrom: string) =>
  `Two-way door share, from each PR body's declared safety pattern (not a checker's verdict); reverts read from main's commits since ${revertsFrom}:`;

/** The line printed in place of a share while no merged change declares a two-way door. */
const NONE = "  no merged change declares a two-way door yet";

/** A share as a whole percentage. */
const percent = (share: number) => `${Math.round(share * 100)}%`;

/** A week's line: its declared count of its merges, its share when one is measured, and its reverts. */
function weekLine(week: TwoWayWeek): string {
  const share =
    week.declaredTwoWayShare === null
      ? ""
      : ` (${percent(week.declaredTwoWayShare)})`;
  return `  ${week.week}: ${week.declared} of ${week.merged} declared two-way${share}; reverted ${week.reverted}`;
}

/** The two-way door share's text lines: the heading, the overall figure or the none-declared line, then each week. */
export function twoWayLines(share: TwoWayDoorShare): string[] {
  const overall =
    share.declaredTwoWayShare === null
      ? NONE
      : `  ${share.declared} of ${share.merged} merged declared two-way (${percent(share.declaredTwoWayShare)}); reverted ${share.reverted}`;
  return [heading(share.revertsFrom), overall, ...share.weeks.map(weekLine)];
}
