export const RANDOMIZED_REASONS = ["experiment", "experiment-control"] as const;

export const EXCLUSIONS = [
  "differentEffort",
  "missingEffort",
  "notRandomized",
] as const;
export type Exclusion = (typeof EXCLUSIONS)[number];

export interface LaunchRecord {
  tierReason?: string | undefined;
  effort?: string | undefined;
}

export type WindowEffortFrom = "setting" | "most common" | "none";

export interface WindowEffort {
  effort: string | null;
  from: WindowEffortFrom;
}

export function isRandomized({ tierReason }: LaunchRecord): boolean {
  return RANDOMIZED_REASONS.some((reason) => reason === tierReason);
}

export function exclusionOf(
  launch: LaunchRecord,
  windowEffort: string | null,
): Exclusion | undefined {
  if (launch.effort === undefined) {
    return "missingEffort";
  }
  if (!isRandomized(launch)) {
    return "notRandomized";
  }
  return launch.effort === windowEffort ? undefined : "differentEffort";
}

export function windowEffortOf(
  launches: LaunchRecord[],
  given: string | undefined,
): WindowEffort {
  if (given !== undefined) {
    return { effort: given, from: "setting" };
  }
  const counts = new Map<string, number>();
  for (const launch of launches) {
    if (isRandomized(launch) && launch.effort !== undefined) {
      counts.set(launch.effort, (counts.get(launch.effort) ?? 0) + 1);
    }
  }
  const [top] = [...counts].sort(
    ([a, an], [b, bn]) => bn - an || a.localeCompare(b),
  );
  return top === undefined
    ? { effort: null, from: "none" }
    : { effort: top[0], from: "most common" };
}
