const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const declares = (value: unknown): boolean =>
  value !== undefined && !(Array.isArray(value) && value.length === 0);

export function serviceHasData(manifest: unknown): boolean {
  const spec = isRecord(manifest) ? manifest.spec : undefined;
  if (!isRecord(spec)) {
    return true;
  }
  return declares(spec.databases) || declares(spec.secrets);
}
