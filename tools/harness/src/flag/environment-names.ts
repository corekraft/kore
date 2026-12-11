export type OutcomeEnvironment = string | readonly string[];

export function namesOf(environment: OutcomeEnvironment): readonly string[] {
  return typeof environment === "string" ? [environment] : environment;
}

export function namedBy(
  value: string | undefined,
  names: readonly string[],
): boolean {
  return value !== undefined && names.includes(value);
}
