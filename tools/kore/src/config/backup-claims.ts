import { platformOwnedDatabases } from "./database-backup.js";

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
  listed: readonly string[],
): PlatformOwnedClaim[] {
  return platformOwnedDatabases
    .filter((cluster) => !listed.includes(cluster))
    .map((cluster) => {
      const claim = claimTable[cluster];
      if (claim === undefined) {
        throw new Error(
          `platform-owned database ${cluster} has no claim namespace in the backup job's table, so its copy cannot be placed: name its service and namespace in platform/backup-claims.ts (decision: Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller)`,
        );
      }
      return { service: claim.service, cluster, namespace: claim.namespace };
    });
}
