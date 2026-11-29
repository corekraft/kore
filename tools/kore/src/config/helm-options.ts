import type { Component } from "./types.js";

// ADR: 0137

/**
 * Whether a release sets helm.takeOwnership without a reason that says what it
 * adopts. Take-ownership lets Helm claim objects an earlier apply created
 * (ADR 0137), so the catalog must say which ones and why.
 */
export function takeOwnershipWithoutReason(component: Component): boolean {
  return (
    component.helm?.takeOwnership === true && !component.helm.reason?.trim()
  );
}
