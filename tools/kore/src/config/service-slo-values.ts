import type { ServiceSlo } from "./service-slo.js";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function isServiceSlo(value: unknown): value is ServiceSlo {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.objective === "number" &&
    typeof value.errorQuery === "string" &&
    typeof value.totalQuery === "string"
  );
}
