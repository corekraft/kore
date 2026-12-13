export const flagsOnByEnvironment: Readonly<
  Record<"nonprod" | "prod", readonly string[]>
> = {
  nonprod: [
    "acme-dns01",
    "acme-issuers",
    "app-delivery",
    "app-env-record-filter",
    "app-host-platform-organization",
    "app-image-ghcr-pull",
    "app-route-external-parent",
    "backstage-after-config",
    "external-gateway",
    "external-gateway-static-listener",
    "gateway-cluster-ip",
    "gateway-namespace-marks",
    "golden-path-databases",
    "golden-path-follow-main",
    "golden-path-signin",
    "in-cluster-ca",
    "keycloak-public-route",
    "overlay-mirror-values",
    "overlay-real-domain",
    "platform-argocd-delivery",
    "platform-dns-fixed-service",
    "platform-organization-service-apis",
    "platform-portal",
    "platform-shared-gateway",
    "postgresql-image-mirror",
    "sealed-secrets",
    "undercurrent-delivery",
  ],
  prod: [
    "acme-dns01",
    "acme-issuers",
    "app-delivery",
    "app-env-record-filter",
    "app-host-platform-organization",
    "app-image-ghcr-pull",
    "app-route-external-parent",
    "backstage-after-config",
    "epyc-ingress-play-vars",
    "epyc-ingress-proxy",
    "epyc-ingress-sni-routes",
    "epyc-public-ports",
    "external-gateway",
    "external-gateway-static-listener",
    "gateway-cluster-ip",
    "gateway-namespace-marks",
    "golden-path-databases",
    "golden-path-follow-main",
    "golden-path-signin",
    "in-cluster-ca",
    "keycloak-public-route",
    "overlay-mirror-values",
    "overlay-real-domain",
    "overlay-real-domain-prod",
    "platform-argocd-delivery",
    "platform-dns-fixed-service",
    "platform-organization-service-apis",
    "platform-portal",
    "platform-shared-gateway",
    "postgresql-image-mirror",
    "sealed-secrets",
    "undercurrent-delivery",
  ],
};

export const overlaysWithFlagsOn = ["nonprod", "prod"] as const;

export const flagsAwaitingNonprodActivation: readonly string[] = [
  "golden-path-databases",
];

export function nonprodListMismatch(
  flag: string,
  listed: boolean,
  value: unknown,
  awaiting: readonly string[] = flagsAwaitingNonprodActivation,
): boolean {
  if (listed && value === false && awaiting.includes(flag)) {
    return false;
  }
  return value !== listed;
}

export function flagsOn(
  features: Record<string, unknown> | undefined,
): string[] {
  return Object.entries(features ?? {})
    .filter(([, value]) => value !== false)
    .map(([flag]) => flag)
    .sort();
}
