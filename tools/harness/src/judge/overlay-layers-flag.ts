import type { BaseOverlay } from "./hints.js";

export const OVERLAY_LAYERS_FLAG = "judge-overlay-layers";

const LOCAL = "local";

export function overlayLayersOn(
  overlays: readonly BaseOverlay[],
  flag: string,
): boolean {
  return overlays.some(
    (overlay) =>
      overlay.environment === LOCAL && overlay.features?.[flag] === true,
  );
}
