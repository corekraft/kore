import type { ReadinessManifest } from "./types.js";

export function readinessFor(...components: string[]): ReadinessManifest {
  return {
    version: 1,
    requirements: [
      { name: "all", step: 7, capability: "controller", components },
    ],
  };
}
