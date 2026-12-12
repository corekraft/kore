import {
  appDeliveryFlag,
  featureEnabled,
  goldenPathDatabasesFlag,
  platformPlan,
  recordOrganizationHostFlag,
  type Environment,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { appMigrationValues } from "./golden-path-delivery-app-migrations.js";
import { refuseUnacceptedDatabases } from "./golden-path-delivery-database-claims.js";
import { claimedNameValues } from "./golden-path-delivery-claimed-names.js";

type Templates = Record<string, { image: string; digest: string }>;

export function migrationHookValues(repository: Repository): {
  migrationHook?: true;
} {
  const features = repository.environment.features;
  return features?.[goldenPathDatabasesFlag] === true &&
    features?.[appDeliveryFlag] === true &&
    features?.["database-backups"] === true
    ? { migrationHook: true }
    : {};
}

async function checkedServiceDatabasesValues(
  repository: Repository,
  runner: Runner,
  revision: string,
  templates: Templates,
): Promise<{ serviceDatabases?: true }> {
  if (repository.environment.features?.[goldenPathDatabasesFlag] !== true) {
    return {};
  }
  await refuseUnacceptedDatabases(
    repository,
    runner,
    revision,
    templates,
    migrationHookValues(repository).migrationHook === true,
  );
  return { serviceDatabases: true };
}

export async function derivedValues(
  repository: Repository,
  runner: Runner,
  revision: string,
  templates: Templates,
) {
  const databases = await checkedServiceDatabasesValues(
    repository,
    runner,
    revision,
    templates,
  );
  return {
    ...databases,
    ...(await claimedNameValues(repository, runner, revision)),
    ...(await appMigrationValues(repository, runner, revision)),
  };
}

export function recordOrganizationHostValues(environment: Environment): {
  recordOrganizationHost: boolean;
  platformOrganization: string;
} {
  return {
    recordOrganizationHost: featureEnabled(
      environment,
      recordOrganizationHostFlag,
    ),
    platformOrganization: platformPlan(environment).organizationId,
  };
}
