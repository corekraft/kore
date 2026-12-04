import type { GoalNumbers } from "../goal/index.js";

export type GoalFigures = Pick<
  GoalNumbers,
  "productOutcomes" | "ownerInterrupts"
>;

export type GoalPair =
  | { readonly before: GoalFigures; readonly after: GoalFigures }
  | { readonly unjudged: string };

export type ReadGoal = (
  changedAt: Date,
  windowDays: number,
) => Promise<GoalPair | undefined>;

function movedPast(from: number, by: number, threshold: number): boolean {
  return by > 0 && by >= from * threshold;
}

export function goalWorsening(
  before: GoalFigures,
  after: GoalFigures,
  threshold: number,
): string[] {
  const moved = (name: string, key: keyof GoalFigures) =>
    `${name} went from ${before[key]} to ${after[key]}`;
  const lost = before.productOutcomes - after.productOutcomes;
  const added = after.ownerInterrupts - before.ownerInterrupts;
  return [
    ...(movedPast(before.productOutcomes, lost, threshold)
      ? [moved("product outcomes", "productOutcomes")]
      : []),
    ...(movedPast(before.ownerInterrupts, added, threshold)
      ? [moved("owner interrupts", "ownerInterrupts")]
      : []),
  ];
}
