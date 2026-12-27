export interface AppRecord {
  name: string;
  environments: readonly string[];
}

export type LeftEntry =
  | { kind: "environment"; environment: string }
  | { kind: "service"; service: string };

export function leftOf(
  oldRecord: AppRecord,
  newRecord?: AppRecord,
): LeftEntry[] {
  if (newRecord === undefined) {
    return [{ kind: "service", service: oldRecord.name }];
  }
  const kept = new Set(newRecord.environments);
  return oldRecord.environments
    .filter((environment) => !kept.has(environment))
    .map((environment): LeftEntry => ({ kind: "environment", environment }));
}
