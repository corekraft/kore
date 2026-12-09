import type { Overlay } from "./overlay.js";

export function overlaysClaiming<
  T extends Pick<Overlay, "environment" | "kubeContext">,
>(name: string, overlays: readonly T[]): T[] {
  const named = overlays.filter((overlay) => overlay.environment === name);
  return named.length > 0
    ? named
    : overlays.filter((overlay) => overlay.kubeContext === name);
}
