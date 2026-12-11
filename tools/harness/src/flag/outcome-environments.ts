import { overlaysClaiming } from "./context-claim.js";
import type { Overlay } from "./overlay.js";

const UNSET_CONTEXT = "REQUIRED";

type Named = Pick<Overlay, "environment" | "kubeContext">;

export function outcomeEnvironments(
  overlay: Named,
  overlays: readonly Named[],
): string[] {
  const own = [overlay.environment];
  const context = overlay.kubeContext;
  if (context === undefined || context === "" || context === UNSET_CONTEXT) {
    return own;
  }
  const [claimant, ...others] = overlaysClaiming(context, overlays);
  return claimant?.environment === overlay.environment && others.length === 0
    ? [...own, context]
    : own;
}
