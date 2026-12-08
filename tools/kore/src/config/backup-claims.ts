import { platformOwnedDatabases } from "./database-backup.js";
import { featureEnabled, platformPortalFlag } from "./features.js";
import type { Environment } from "./types.js";

export interface PlatformOwnedClaim {
  service: string;
  cluster: string;
  namespace: string;
}

const claimTable: Readonly<
  Record<string, { service: string; namespace: string }>
> = {
  "keycloak-db": { service: "keycloak", namespace: "keycloak" },
};

export function platformOwnedClaims(
  environment: Pick<Environment, "features">,
  listed: readonly string[],
): PlatformOwnedClaim[] {
  for (const cluster of platformOwnedDatabases) {
    if (listed.includes(cluster)) {
      throw new Error(
        `service lists platform-owned database ${cluster}, which kore claims itself: remove it from the service's databases so its copy keeps the platform claim`,
      );
    }
  }
  if (!featureEnabled(environment, platformPortalFlag)) {
    return [];
  }
  return platformOwnedDatabases.map((cluster) => {
    const claim = claimTable[cluster];
    if (claim === undefined) {
      throw new Error(
        `platform-owned database ${cluster} has no claim namespace in the backup job's table, so its copy cannot be placed: name its service and namespace in config/backup-claims.ts (decision: Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller, docs/domains/data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)`,
      );
    }
    return { service: claim.service, cluster, namespace: claim.namespace };
  });
}
