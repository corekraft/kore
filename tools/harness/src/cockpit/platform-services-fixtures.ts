import { vi } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";

export const COMMIT = "d4e9e2cc963b32d33fd5a18371e0fe2bdaaa3039";
export const ROOT = "/repo";
export const COMPONENTS = "infra/catalog/components.yaml";
export const ENVIRONMENT = "infra/environments/nonprod/environment.yaml";
export const CHECKOUT_COMPONENTS = `${ROOT}/${COMPONENTS}`;

export const COMPONENTS_JSON = JSON.stringify({
  components: [
    {
      name: "oci-registry",
      readiness: ["deployment/oci-registry", "certificate/oci-registry-tls"],
    },
    { name: "kore-storage", readiness: ["storageclass/kore-standard"] },
    {
      name: "metrics-server",
      featureFlag: "autoscaling-defaults",
      readiness: ["deployment/metrics-server"],
    },
    {
      name: "argocd",
      featureFlag: "platform-argocd-delivery",
      readiness: ["statefulset/argocd-application-controller"],
    },
    {
      name: "agentgateway",
      featureFlag: "ingress-agentgateway",
      readiness: ["daemonset/agentgateway"],
    },
  ],
});

export const ENVIRONMENT_JSON = JSON.stringify({
  features: {
    "autoscaling-defaults": false,
    "platform-argocd-delivery": true,
  },
});

export const HEALTHY = {
  [COMPONENTS]: COMPONENTS_JSON,
  [ENVIRONMENT]: ENVIRONMENT_JSON,
};

export function gitAt(records: Record<string, string>) {
  const run = vi.fn<Runner["run"]>(async (_command, args) => {
    const spec = args[1] ?? "";
    const path = spec.slice(spec.indexOf(":") + 1);
    if (path in records) {
      return { stdout: records[path]!, stderr: "", code: 0 };
    }
    return {
      stdout: "",
      stderr: `fatal: path '${path}' does not exist in '${COMMIT}'`,
      code: 128,
    };
  });
  return { runner: { run } as Runner, run };
}

export function checkoutWith(text: string | undefined) {
  const readFile = vi.fn(async (path: string) => {
    if (path === CHECKOUT_COMPONENTS && text !== undefined) {
      return text;
    }
    throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
  });
  return { fs: { readFile } as unknown as FileSystem, readFile };
}
