import { isLocalProvider, type Repository } from "../config/index.js";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { appUp, type AppUpOptions } from "../app/index.js";
import {
  buildAndSignLocalImage,
  loadImageLock,
  pruneRegistryTagsInCluster,
  pruneStaleImageTags,
  removeAppImageLock,
  RegistryPruneError,
  type BuiltLocalImage,
  type ImageLockEntry,
  type LockedImage,
} from "../images/index.js";
import { syncLocalSecrets } from "../security/index.js";
import {
  platformDestroy,
  platformStop,
  platformUp,
} from "../platform/index.js";
import {
  CommandError,
  environmentStatePath,
  type Runner,
} from "../runtime/index.js";

export interface LocalLifecycleDependencies {
  platformUp?: typeof platformUp;
  appUp?: (
    repository: Repository,
    runner: Runner,
    name: string,
    image?: LockedImage,
    options?: AppUpOptions,
  ) => Promise<void>;
  buildImage?: (
    repository: Repository,
    runner: Runner,
    name: string,
    entry: ImageLockEntry,
  ) => Promise<BuiltLocalImage>;
  syncSecrets?: typeof syncLocalSecrets;
  pruneImageTags?: typeof pruneStaleImageTags;
  pruneRegistryTags?: typeof pruneRegistryTagsInCluster;
  platformStop?: typeof platformStop;
  platformDestroy?: typeof platformDestroy;
}

function assertLocal(repository: Repository): void {
  if (!isLocalProvider(repository.environment)) {
    throw new Error(
      `local lifecycle commands only manage k3d environments; environment ${repository.environment.name} is ${repository.environment.provider}`,
    );
  }
}

async function pruneStaleTags(
  repository: Repository,
  runner: Runner,
  dependencies: LocalLifecycleDependencies,
): Promise<void> {
  try {
    await (dependencies.pruneImageTags ?? pruneStaleImageTags)(
      repository,
      runner,
    );
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    process.stderr.write(
      `could not prune stale local image tags, continuing: ${error.message}\n`,
    );
  }
  try {
    await (dependencies.pruneRegistryTags ?? pruneRegistryTagsInCluster)(
      repository,
      runner,
    );
  } catch (error) {
    if (!(
      error instanceof CommandError || error instanceof RegistryPruneError
    )) {
      throw error;
    }
    process.stderr.write(
      `could not prune registry tags, continuing: ${error.message}\n`,
    );
  }
}

function gatingFlags(repository: Repository, application: string): string[] {
  const gate = `apps/${application}/**`;
  return repository.flags.flags
    .filter((entry) => entry.gates?.includes(gate) === true)
    .map((entry) => entry.name);
}

function deploymentOrder(
  repository: Repository,
  applications: string[],
): string[] {
  const gated = (application: string) =>
    gatingFlags(repository, application).length > 0;
  return [
    ...applications.filter((application) => !gated(application)),
    ...applications.filter(gated),
  ];
}

function skipLine(
  repository: Repository,
  application: string,
  flag: string,
): string {
  const { name } = repository.environment;
  return `local up skips ${application}: its feature flag ${flag} gates apps/${application}/** and is off in the ${name} environment. The flag goes on only through its activation with harness flag activate, never through a hand edit of the environment file, so ${application} builds and deploys after that activation.\n`;
}

export async function localUp(
  repository: Repository,
  runner: Runner,
  dependencies: LocalLifecycleDependencies = {},
  options: { removeAlertDelivery?: boolean | undefined } = {},
): Promise<void> {
  assertLocal(repository);
  const lock = await loadImageLock(repository.root);
  await (dependencies.platformUp ?? platformUp)(repository, runner, {
    removeAlertDelivery: options.removeAlertDelivery,
  });
  await (dependencies.syncSecrets ?? syncLocalSecrets)(repository, runner);
  await pruneStaleTags(repository, runner, dependencies);
  const localEntries: Record<string, ImageLockEntry> = {};
  const localLockPath = environmentStatePath(
    repository.root,
    repository.environment.name,
    "local-images.lock.json",
  );
  await mkdir(dirname(localLockPath), { recursive: true });
  await rm(localLockPath, { force: true });
  const applications = Object.keys(lock.entries).sort();
  for (const application of deploymentOrder(repository, applications)) {
    const offFlag = gatingFlags(repository, application).find(
      (flag) => repository.environment.features?.[flag] !== true,
    );
    if (offFlag !== undefined) {
      process.stderr.write(skipLine(repository, application, offFlag));
      continue;
    }
    const built = await (dependencies.buildImage ?? buildAndSignLocalImage)(
      repository,
      runner,
      application,
      lock.entries[application]!,
    );
    localEntries[application] = {
      image: lock.entries[application]!.image,
      digest: built.image.digest,
      signer: built.image.signer,
    };
    await writeFile(
      localLockPath,
      JSON.stringify(
        {
          version: 1,
          authorizedSigners: ["local-kore-key"],
          entries: localEntries,
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
    await (dependencies.appUp ?? appUp)(
      repository,
      runner,
      application,
      built.image,
      { publicKey: built.publicKey },
    );
  }
}

export async function localDown(
  repository: Repository,
  runner: Runner,
  options: { prune: boolean; purgeData: boolean; force?: boolean },
  dependencies: LocalLifecycleDependencies = {},
): Promise<void> {
  assertLocal(repository);
  if (options.purgeData && !options.prune) {
    throw new Error(
      "--purge-data requires --prune; local down only destroys the cluster with --prune",
    );
  }
  if (options.prune) {
    const state = (file: string) =>
      environmentStatePath(repository.root, repository.environment.name, file);
    await (dependencies.platformDestroy ?? platformDestroy)(
      repository,
      runner,
      {
        yes: true,
        purgeData: options.purgeData,
        force: options.force === true,
      },
      {},
      async () => {
        await rm(state("local-images.lock.json"), { force: true });
        await rm(state("local-signing.pub"), { force: true });
        await removeAppImageLock(repository.root, repository.environment.name);
      },
    );
  } else {
    await (dependencies.platformStop ?? platformStop)(
      repository,
      runner,
      {},
      {
        force: options.force === true,
      },
    );
  }
}
