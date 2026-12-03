import { DEFAULT_MIN_CATEGORISED_SEND_BACKS } from "./cost.js";

const KEY = "cost.minCategorisedSendBacks";

export function minCategorisedSendBacksOf(
  file: string,
  value: unknown,
): number | { error: string } {
  if (value === undefined) {
    return DEFAULT_MIN_CATEGORISED_SEND_BACKS;
  }
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 1) {
    return value;
  }
  return {
    error: `Invalid ${file}: key "${KEY}" must be a whole number of at least 1 (${DEFAULT_MIN_CATEGORISED_SEND_BACKS} is proposed). Fix the value, or remove the key to use ${DEFAULT_MIN_CATEGORISED_SEND_BACKS}.`,
  };
}
