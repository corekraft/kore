export const flagsOnByEnvironment: Readonly<
  Record<"nonprod" | "prod", readonly string[]>
> = {
  nonprod: [
    "app-env-record-filter",
    "app-host-platform-organization",
    "backstage-after-config",
    "gateway-cluster-ip",
    "gateway-namespace-marks",
    "golden-path-signin",
    "in-cluster-ca",
    "platform-argocd-delivery",
    "platform-dns-fixed-service",
    "platform-organization-service-apis",
    "platform-portal",
    "platform-shared-gateway",
    "sealed-secrets",
    "undercurrent-delivery",
  ],
  prod: [
    "epyc-ingress-play-vars",
    "epyc-ingress-proxy",
    "epyc-ingress-sni-routes",
    "epyc-public-ports",
    "platform-argocd-delivery",
    "platform-organization-service-apis",
  ],
};

export const overlaysWithFlagsOn = ["nonprod", "prod"] as const;

export function flagsOn(
  features: Record<string, unknown> | undefined,
): string[] {
  return Object.entries(features ?? {})
    .filter(([, value]) => value !== false)
    .map(([flag]) => flag)
    .sort();
}
