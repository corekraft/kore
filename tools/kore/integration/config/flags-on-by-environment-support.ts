export const flagsOnByEnvironment: Readonly<
  Record<"nonprod" | "prod", readonly string[]>
> = {
  nonprod: [
    "platform-argocd-delivery",
    "platform-organization-service-apis",
    "platform-portal",
    "undercurrent-delivery",
    "platform-shared-gateway",
    "golden-path-signin",
  ],
  prod: [],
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
