import {
  databaseBackupsFlag,
  featureEnabled,
  fixedSystemNamespaces,
  type Repository,
} from "../config/index.js";
import { backupJobNamespace, freshnessNamespace } from "../cluster/index.js";

export { fixedSystemNamespaces };

function backupNamespaces(repository: Repository): string[] {
  return featureEnabled(repository.environment, databaseBackupsFlag)
    ? [backupJobNamespace, freshnessNamespace]
    : [];
}

export function platformNamespaces(repository: Repository): string[] {
  return [
    ...new Set([
      ...fixedSystemNamespaces,
      ...repository.catalog.components
        .filter(({ applicationNamespace }) => applicationNamespace !== true)
        .map(({ namespace }) => namespace),
      ...backupNamespaces(repository),
    ]),
  ].sort();
}
