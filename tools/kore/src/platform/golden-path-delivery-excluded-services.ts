import {
  committedEnvironment,
  featureEnabled,
  isLocalProvider,
  servicesDirectory,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  appliesTo,
  listing,
  recordSpec,
  serviceName,
  serviceRecordFilesAt,
} from "./golden-path-delivery-app-migrations.js";

const releaseSuffix = ".release.json";
const appEnvRecordFilterFlag = "app-env-record-filter";

async function recordFiles(
  repository: Repository,
  runner: Runner,
  revision: string,
): Promise<string[]> {
  const inEnvironment = await listing(
    repository,
    runner,
    revision,
    servicesDirectory(committedEnvironment(repository.environment)),
  );
  const inRegistrations = await serviceRecordFilesAt(
    repository,
    runner,
    revision,
    repository.environment.name,
  );
  return [
    ...inEnvironment.filter(
      (file) => file.endsWith(".json") && !file.endsWith(releaseSuffix),
    ),
    ...inRegistrations,
  ];
}

export async function excludedServiceValues(
  repository: Repository,
  runner: Runner,
  revision: string,
): Promise<{ excludedServices?: string[] }> {
  const { environment } = repository;
  if (
    !featureEnabled(environment, appEnvRecordFilterFlag) ||
    isLocalProvider(environment)
  ) {
    return {};
  }
  const excluded = new Set<string>();
  for (const file of await recordFiles(repository, runner, revision)) {
    const spec = await recordSpec(repository, runner, revision, file);
    if (!appliesTo(spec, environment.name)) {
      excluded.add(serviceName(file));
    }
  }
  return excluded.size === 0 ? {} : { excludedServices: [...excluded].sort() };
}
