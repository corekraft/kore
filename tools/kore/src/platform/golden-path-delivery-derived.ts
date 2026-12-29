import {
  appDeliveryFlag,
  backupRequestHookFlag,
  committedEnvironment,
  environmentRecordsFolder,
  featureEnabled,
  goldenPathDatabasesFlag,
  platformPlan,
  recordOrganizationHostFlag,
  type Environment,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  appMigrationValues,
  type GoldenPathDeliveryValuesWithMigrations,
} from "./golden-path-delivery-app-migrations.js";
import { refuseUnacceptedDatabases } from "./golden-path-delivery-database-claims.js";
import { excludedServiceValues } from "./golden-path-delivery-excluded-services.js";
import { claimedNameValues } from "./golden-path-delivery-claimed-names.js";

type Templates = Record<string, { image: string; digest: string }>;

export function migrationHookValues(repository: Repository): {
  migrationHook?: true;
} {
  const features = repository.environment.features;
  return features?.[goldenPathDatabasesFlag] === true &&
    features?.[appDeliveryFlag] === true &&
    features?.["database-backups"] === true &&
    features?.[backupRequestHookFlag] === true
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
): Promise<Partial<GoldenPathDeliveryValuesWithMigrations>> {
  const databases = await checkedServiceDatabasesValues(
    repository,
    runner,
    revision,
    templates,
  );
  return {
    ...databases,
    ...(await claimedNameValues(repository, runner, revision)),
    ...(await excludedServiceValues(repository, runner, revision)),
    ...(await migrationListValues(repository, runner, revision)),
  };
}

async function migrationListValues(
  repository: Repository,
  runner: Runner,
  revision: string,
): Promise<Partial<GoldenPathDeliveryValuesWithMigrations>> {
  if (repository.environment.features?.[goldenPathDatabasesFlag] !== true) {
    return {};
  }
  return appMigrationValues(repository, runner, revision);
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

const followMainFlag = "golden-path-follow-main";
const followProofFlag = "golden-path-follow-proof";
const proofFlagName = /^[a-z][a-z0-9-]*$/;

export function followRevisionValues(repository: Repository): {
  followProof?: string;
} {
  const { environment } = repository;
  if (environment.features?.[followProofFlag] !== true) {
    return {};
  }
  if (environment.features?.[followMainFlag] === true) {
    throw new Error(
      `${followMainFlag} and ${followProofFlag} are both on; the revision can follow one branch, so turn one of them off`,
    );
  }
  const proofFlag = environment.goldenPathProofFlag;
  if (proofFlag === undefined) {
    throw new Error(
      `${followProofFlag} is on in ${environment.name} but goldenPathProofFlag is not set; add "goldenPathProofFlag": "<flag name>" to the ${environment.name} overlay, or turn ${followProofFlag} off`,
    );
  }
  if (!proofFlagName.test(proofFlag)) {
    throw new Error(
      `goldenPathProofFlag ${proofFlag} must be lowercase letters, digits and hyphens, starting with a letter`,
    );
  }
  return { followProof: proofFlag };
}

const environmentRecordsStageFlag = "environment-records-stage";

export function environmentRecordsValues(
  environment: Pick<Environment, "name" | "provider" | "features">,
): { environmentRecordsPath?: string } {
  if (environment.features?.[environmentRecordsStageFlag] !== true) {
    return {};
  }
  const folder = environmentRecordsFolder(committedEnvironment(environment));
  return folder === undefined ? {} : { environmentRecordsPath: folder };
}
