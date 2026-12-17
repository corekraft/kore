import { canaryClaim } from "./canary-claim.js";
import { platformOwnedDatabases } from "./database-backup.js";
import { enabledComponents } from "./features.js";
import type { Repository } from "./types.js";

export interface PlatformOwnedClaim {
  service: string;
  cluster: string;
  namespace: string;
}

const claimTable: Readonly<
  Record<string, { service: string; namespace: string; component: string }>
> = {
  "keycloak-db": {
    service: "keycloak",
    namespace: "keycloak",
    component: "kore-platform-keycloak",
  },
  [canaryClaim.name]: {
    service: "canary",
    namespace: canaryClaim.namespace,
    component: canaryClaim.component,
  },
};

export function platformOwnedClaims(
  repository: Pick<Repository, "catalog" | "environment">,
  listed: readonly string[],
): PlatformOwnedClaim[] {
  for (const cluster of platformOwnedDatabases) {
    if (listed.includes(cluster)) {
      throw new Error(
        `service lists platform-owned database ${cluster}, which kore claims itself: remove it from the service's databases so its copy keeps the platform claim`,
      );
    }
  }
  const enabled = new Set(
    enabledComponents(repository).map((component) => component.name),
  );
  return platformOwnedDatabases.flatMap((cluster) => {
    const claim = claimTable[cluster];
    if (claim === undefined) {
      throw new Error(
        `platform-owned database ${cluster} has no claim namespace in the backup job's table, so its copy cannot be placed: name its service and namespace in config/backup-claims.ts (decision: Retained databases are backed up by a scheduled age-encrypted dump and restored only from the controller, docs/domains/data-protection/decisions/0155-retained-databases-are-backed-up-by-a-scheduled-age-encrypted-dump-and-restored-only-from-the-controller.md)`,
      );
    }
    if (
      !repository.catalog.components.some(
        ({ name }) => name === claim.component,
      )
    ) {
      throw new Error(
        `platform-owned database ${cluster} is claimed by ${claim.component}, which the component catalog does not declare: restore that component in infra/catalog/components.yaml, or name the component that creates ${cluster} in config/backup-claims.ts`,
      );
    }
    if (!enabled.has(claim.component)) {
      return [];
    }
    return [{ service: claim.service, cluster, namespace: claim.namespace }];
  });
}
