import {
  appImageTrustFlag,
  featureEnabled,
  registryTailnetForwardFlag,
  trustedAppSubjects,
  type Repository,
} from "../config/index.js";
import { componentRefusal } from "./app-image-components.js";
import { readAppImageLock, type AppImageService } from "./app-image-lock.js";
import { appImageReference } from "./app-image-reference.js";
import { tailnetForwardApplies } from "./registry.js";
import { readServiceSourceRepository } from "./service-source-repository.js";

export interface AppImageCopyData {
  entry: AppImageService;
  source: string;
  subjects: string[];
  references: { bff: string; frontend?: string };
}

export async function prepareAppImageCopy(
  repository: Repository,
  service: string,
): Promise<AppImageCopyData> {
  const { environment } = repository;
  const name = environment.name;
  if (!featureEnabled(environment, registryTailnetForwardFlag)) {
    throw new Error(
      environment.provider === "managed"
        ? `The flag registry-tailnet-forward is off in ${name}. To fix: record the live-run outcome for registry-tailnet-forward in ${name}, then run harness flag activate registry-tailnet-forward --environment ${name}`
        : `The flag registry-tailnet-forward is off in ${name}. The flag applies only to a managed environment. To fix: copy the app images in a managed environment instead`,
    );
  }
  if (!tailnetForwardApplies(repository)) {
    throw new Error(
      `The registry forward does not apply to the ${name} environment. The forward needs a managed environment whose registry is in-cluster (has a clusterIP). To fix: copy the app images in such an environment`,
    );
  }
  if (!featureEnabled(environment, appImageTrustFlag)) {
    throw new Error(
      `The flag app-image-trust is off. To fix: record the live-run outcome for app-image-trust in ${name}, then run harness flag activate app-image-trust --environment ${name}`,
    );
  }
  const subjects = trustedAppSubjects(repository);
  if (subjects.length === 0) {
    throw new Error(
      `The environment ${name} has no subject in trust.appSubjects. To fix: add the platform image workflow at its 40 hex commit to trust.appSubjects`,
    );
  }
  const lock = await readAppImageLock(repository.root, name);
  const entry: AppImageService | undefined = lock?.services[service];
  if (entry === undefined) {
    throw new Error(
      `The app image lock of ${name} has no entry for the service ${service}. To fix: run kore images lock --source <folder> for the service, then copy again`,
    );
  }
  const record = await readServiceSourceRepository(
    repository.root,
    name,
    service,
  );
  const refusal = componentRefusal(service, record, entry);
  if (refusal !== undefined) {
    throw new Error(refusal);
  }
  return {
    entry,
    source: record.signingRepository,
    subjects,
    references: {
      ...(entry.components.frontend === undefined
        ? {}
        : {
            frontend: appImageReference(repository, entry.components.frontend),
          }),
      bff: appImageReference(repository, entry.components.bff),
    },
  };
}
