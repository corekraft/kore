import type { ChartDeliveryValues } from "../config/index.js";

export function argocdCoreSyncWavesDeliveryArgs(
  delivery: ChartDeliveryValues,
): string[] {
  return delivery.argocdCoreSyncWaves === true
    ? ["--set", "argocdCoreSyncWaves=true"]
    : [];
}
