import type { TwoWayDoorShare, TwoWayWeek } from "../flow/index.js";

const heading = (revertsFrom: string) =>
  `Two-way door share, from each PR body's declared safety pattern (not a checker's verdict); reverts read from main's commits since ${revertsFrom}:`;

const NONE = "  no merged change declares a two-way door yet";

const percent = (share: number) => `${Math.round(share * 100)}%`;

function weekLine(week: TwoWayWeek): string {
  const share =
    week.declaredTwoWayShare === null
      ? ""
      : ` (${percent(week.declaredTwoWayShare)})`;
  return `  ${week.week}: ${week.declared} of ${week.merged} declared two-way${share}; reverted ${week.reverted}`;
}

export function twoWayLines(share: TwoWayDoorShare): string[] {
  const overall =
    share.declaredTwoWayShare === null
      ? NONE
      : `  ${share.declared} of ${share.merged} merged declared two-way (${percent(share.declaredTwoWayShare)}); reverted ${share.reverted}`;
  return [heading(share.revertsFrom), overall, ...share.weeks.map(weekLine)];
}
