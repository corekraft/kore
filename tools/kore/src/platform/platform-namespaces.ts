import {
  databaseBackupsFlag,
  featureEnabled,
  fixedSystemNamespaces,
  type Component,
  type Repository,
} from "../config/index.js";
import { backupJobNamespace, freshnessNamespace } from "../cluster/index.js";

export { fixedSystemNamespaces };

function backupNamespaces(repository: Repository): string[] {
  return featureEnabled(repository.environment, databaseBackupsFlag)
    ? [backupJobNamespace, freshnessNamespace]
    : [];
}

function isActiveApplicationComponent(
  repository: Repository,
  component: Component,
): boolean {
  return (
    component.applicationNamespace === true &&
    (component.featureFlag === undefined ||
      featureEnabled(repository.environment, component.featureFlag))
  );
}

export function platformNamespaces(repository: Repository): string[] {
  return [
    ...new Set([
      ...fixedSystemNamespaces,
      ...repository.catalog.components
        .filter(
          (component) => !isActiveApplicationComponent(repository, component),
        )
        .map(({ namespace }) => namespace),
      ...backupNamespaces(repository),
    ]),
  ].sort();
}
