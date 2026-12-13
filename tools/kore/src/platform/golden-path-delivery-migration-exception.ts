import {
  appImageGhcrPullFlag,
  goldenPathDatabasesFlag,
} from "../config/index.js";

export interface MigrationRoute {
  environment: string;
  service: string;
  databases: boolean;
  ghcrPull: boolean;
  releaseFile: boolean;
  waitsForRelease: boolean;
}

export function refuseMigrationWithoutRoute(route: MigrationRoute): void {
  const { environment, service } = route;
  const falseConditions: string[] = [];
  if (!route.databases) {
    falseConditions.push(
      `${goldenPathDatabasesFlag} is off: wait until ${goldenPathDatabasesFlag} is activated in ${environment}`,
    );
  }
  if (!route.ghcrPull) {
    falseConditions.push(
      `${appImageGhcrPullFlag} is off: wait until ${appImageGhcrPullFlag} is activated in ${environment}`,
    );
  }
  if (!route.releaseFile && !route.waitsForRelease) {
    falseConditions.push(
      `infra/environments/${environment}/services/${service}.release.json is not committed at the revision: publish the release and commit that file`,
    );
  }
  if (falseConditions.length === 0) {
    return;
  }
  throw new Error(
    `Service ${service} in ${environment} has a spec.migration.command, so its database migration must run, but ${falseConditions.length} condition(s) are false. ${falseConditions.join("; ")}. Or remove spec.migration from the record of ${service}. Then run the command again.`,
  );
}
