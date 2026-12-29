import { posix } from "node:path";
import {
  appImageGhcrPullFlag,
  committedEnvironment,
  featureEnabled,
  goldenPathDatabasesFlag,
  isLocalProvider,
  migrationWaitsForReleaseFlag,
  parseRecord,
  serviceRecordFiles,
  servicesDirectory,
  type GoldenPathDeliveryValues,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { refuseMigrationWithoutRoute } from "./golden-path-delivery-migration-exception.js";
import { git } from "./kore-repository.js";

export type GoldenPathDeliveryValuesWithMigrations =
  GoldenPathDeliveryValues & {
    appMigrations?: string[];
    excludedServices?: string[];
  };

const releaseSuffix = ".release.json";

export async function listing(
  repository: Repository,
  runner: Runner,
  revision: string,
  directory: string,
): Promise<string[]> {
  const output = await git(repository, runner, [
    "ls-tree",
    "--name-only",
    revision,
    "--",
    `${directory}/`,
  ]);
  return output.split("\n").filter((file) => file !== "");
}

export function serviceRecordFilesAt(
  repository: Repository,
  runner: Runner,
  revision: string,
  environment: string,
): Promise<string[]> {
  return serviceRecordFiles(
    (folder) => listing(repository, runner, revision, folder),
    environment,
  );
}

function hasCommand(spec: Record<string, unknown>): boolean {
  const migration = spec["migration"] as { command?: unknown } | null;
  const command = migration?.command;
  return Array.isArray(command) ? command.length > 0 : Boolean(command);
}

export async function recordSpec(
  repository: Repository,
  runner: Runner,
  revision: string,
  file: string,
): Promise<Record<string, unknown>> {
  const text = await git(repository, runner, ["show", `${revision}:${file}`]);
  const manifest = (await parseRecord(file, text)) as {
    spec?: Record<string, unknown>;
  } | null;
  if (manifest === null) {
    throw new Error(
      `${file} at ${revision} is empty, so it has no spec. Write its metadata and spec fields, then commit.`,
    );
  }
  return manifest.spec ?? {};
}

export function serviceName(file: string): string {
  return posix.basename(file, posix.extname(file));
}

export function appliesTo(spec: Record<string, unknown>, environment: string) {
  const environments = spec["environments"];
  return !Array.isArray(environments) || environments.includes(environment);
}

async function servicesWithCommand(
  repository: Repository,
  runner: Runner,
  revision: string,
  files: string[],
  environment: string,
): Promise<Set<string>> {
  const names = new Set<string>();
  for (const file of files) {
    const spec = await recordSpec(repository, runner, revision, file);
    if (appliesTo(spec, environment) && hasCommand(spec)) {
      names.add(serviceName(file));
    }
  }
  return names;
}

export async function appMigrationValues(
  repository: Repository,
  runner: Runner,
  revision: string,
): Promise<{ appMigrations?: string[] }> {
  const { environment } = repository;
  if (isLocalProvider(environment)) {
    return {};
  }
  const directory = servicesDirectory(committedEnvironment(environment));
  const inEnvironment = await listing(repository, runner, revision, directory);
  const inRegistrations = await serviceRecordFilesAt(
    repository,
    runner,
    revision,
    environment.name,
  );
  const records = [
    ...inEnvironment.filter(
      (file) => file.endsWith(".json") && !file.endsWith(releaseSuffix),
    ),
    ...inRegistrations,
  ];
  const releases = new Set(
    inEnvironment
      .filter((file) => file.endsWith(releaseSuffix))
      .map((file) => posix.basename(file, releaseSuffix)),
  );
  const migrating = await servicesWithCommand(
    repository,
    runner,
    revision,
    records,
    environment.name,
  );
  const features = environment.features;
  const waitsForRelease = featureEnabled(
    environment,
    migrationWaitsForReleaseFlag,
  );
  const waiting: string[] = [];
  for (const service of migrating) {
    const releaseFile = releases.has(service);
    refuseMigrationWithoutRoute({
      environment: environment.name,
      service,
      databases: features?.[goldenPathDatabasesFlag] === true,
      ghcrPull: features?.[appImageGhcrPullFlag] === true,
      releaseFile,
      waitsForRelease,
    });
    if (waitsForRelease && !releaseFile) {
      waiting.push(service);
      migrating.delete(service);
    }
  }
  noticeOfWaitingMigrations(environment.name, waiting);
  return migrating.size === 0 ? {} : { appMigrations: [...migrating].sort() };
}

function noticeOfWaitingMigrations(environment: string, waiting: string[]) {
  if (waiting.length === 0) {
    return;
  }
  process.stderr.write(
    `notice: ${migrationWaitsForReleaseFlag} is on, so the render for ${environment} leaves out the migration of ${waiting.sort().join(", ")}: no release file is committed yet. The render keeps the template images and the database claim. Publish the release and commit its infra/environments/${environment}/services/<service>.release.json, then run the command again.\n`,
  );
}
