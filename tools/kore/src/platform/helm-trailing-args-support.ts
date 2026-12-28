import type { Repository } from "../config/index.js";

export function withUndercurrentFlag(
  on: boolean,
  names: string[],
  features: Record<string, boolean> = {},
): Repository {
  return {
    root: "/repo",
    versions: { tools: {}, kubernetes: "1.34", components: {}, images: {} },
    seeds: { seeds: [] },
    readiness: { version: 1, requirements: [] },
    approved: { images: [] },
    catalog: { components: [] },
    flags: { flags: [] },
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext: "k3d-kore-local",
      registry: { address: "localhost:5000" },
      platform: { domain: "kore.internal", organizationId: "kore" },
      secrets: { storeName: "openbao", sourceNamespace: "secrets" },
      telemetry: { otlpEndpoint: "http://otel.kore.internal:4317" },
      features: { "undercurrent-delivery": on, ...features },
    },
    suborgs: [],
    serviceRecords: names.map((name) => ({ name, organization: "platform" })),
  };
}
