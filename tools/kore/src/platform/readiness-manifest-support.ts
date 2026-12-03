import type { Repository } from "../config/index.js";
import type { ComponentStatus } from "./status.js";

export function repositoryWith(
  requirements: {
    name: string;
    step: number;
    capability: string;
    components?: string[];
    platformChecks?: string[];
  }[],
): Repository {
  return {
    readiness: { version: 1, requirements },
    environment: { name: "local", kubeContext: "k3d-kore-local" },
  } as unknown as Repository;
}

export const row = (
  name: string,
  status: ComponentStatus["status"],
  detail = "ok",
) => ({ name, namespace: "kore-system", status, detail }) as ComponentStatus;

export const manifest = repositoryWith([
  {
    name: "gateway-ready",
    step: 1,
    capability: "ingress",
    components: ["gateway"],
  },
  {
    name: "policy-ready",
    step: 2,
    capability: "policy",
    components: ["policy", "gate"],
    platformChecks: ["registry-trust"],
  },
]);
