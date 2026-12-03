import type { Component } from "./types.js";

export function takeOwnershipWithoutReason(component: Component): boolean {
  return (
    component.helm?.takeOwnership === true && !component.helm.reason?.trim()
  );
}
