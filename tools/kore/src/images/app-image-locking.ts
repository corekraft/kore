import {
  appImageTrustFlag,
  featureEnabled,
  goldenPathAppImagesFlag,
  trustedAppSubjects,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { componentRefusal } from "./app-image-components.js";
import {
  writeAppImageService,
  type AppImageService,
} from "./app-image-lock.js";
import { checkAppMigrations } from "./app-image-migrations.js";
import { appImageRecord } from "./app-image-record.js";
import { verifyAppImageService } from "./app-image-verify.js";
import { readServiceSourceRepository } from "./service-source-repository.js";

export interface AppImageLockRequest {
  service: string;
  commit: string;
  frontend?: string | undefined;
  bff: string;
  source: string;
}

const servicePattern = /^[a-z0-9-]+$/;
const commitPattern = /^[0-9a-f]{40}$/;
const digestPattern = /^sha256:[a-f0-9]{64}$/;

function checkRequest(request: AppImageLockRequest): void {
  if (!servicePattern.test(request.service)) {
    throw new Error(
      `images lock has the service name ${request.service}, and a service name must match [a-z0-9-]+. To fix: give the name of the Service record, such as undercurrent`,
    );
  }
  if (!commitPattern.test(request.commit)) {
    throw new Error(
      `images lock has the commit ${request.commit}, which is not 40 lowercase hex characters (a tag or a short commit is refused). To fix: give the 40 hex commit the platform workflow was built from`,
    );
  }
  const named: Array<[string, string]> = [["bff", request.bff]];
  if (request.frontend !== undefined) {
    named.push(["frontend", request.frontend]);
  }
  for (const [name, digest] of named) {
    if (!digestPattern.test(digest)) {
      throw new Error(
        `images lock has the ${name} digest ${digest}, which is not sha256 with 64 hex characters (a tag is refused). To fix: give the digest the platform workflow pushed for ${name}`,
      );
    }
  }
}

export async function lockAppImage(
  runner: Runner,
  repository: Repository,
  request: AppImageLockRequest,
): Promise<AppImageService> {
  if (!featureEnabled(repository.environment, goldenPathAppImagesFlag)) {
    throw new Error(
      `app image lock needs the flag ${goldenPathAppImagesFlag}, which is off for ${repository.environment.name}, so nothing was locked. To fix: only harness flag activate turns it on, after a recorded outcome; then rerun images lock with --source <folder>`,
    );
  }
  const environment = repository.environment.name;
  if (!featureEnabled(repository.environment, appImageTrustFlag)) {
    throw new Error(
      `app image lock needs the flag ${appImageTrustFlag}, which is off for ${environment}, so nothing was locked. To fix: record the live-run outcome for ${appImageTrustFlag} in ${environment}, then run harness flag activate ${appImageTrustFlag} --environment ${environment}, then rerun images lock`,
    );
  }
  checkRequest(request);
  const { service, commit, frontend, bff, source: checkout } = request;
  const source = await readServiceSourceRepository(
    repository.root,
    environment,
    service,
  );
  const entry = appImageRecord(source.repository, commit, frontend, bff);
  const refusal = componentRefusal(service, source, entry);
  if (refusal !== undefined) {
    throw new Error(refusal);
  }
  const verdict = await verifyAppImageService(
    runner,
    service,
    entry,
    source.signingRepository,
    trustedAppSubjects(repository),
  );
  if (verdict !== "ready") {
    throw new Error(
      `app image service ${service} has no image at the digests given, so nothing was locked. To fix: publish the service from its platform workflow, then rerun images lock with --source <folder> and the commit and digests that workflow published`,
    );
  }
  const migrations = await checkAppMigrations(runner, checkout, commit);
  const locked: AppImageService =
    migrations === undefined
      ? entry
      : {
          ...entry,
          migrations: migrations.migrations,
          migrationFiles: migrations.migrationFiles,
        };
  await writeAppImageService(repository.root, environment, service, locked);
  return locked;
}
