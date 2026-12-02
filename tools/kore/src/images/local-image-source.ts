import { join } from "node:path";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { resolveBuildInputs } from "./local-image-base.js";
import { contextInputs, sourceTagOf } from "./local-image-context.js";
import type { ImageLockEntry, LockedImage } from "./image-lock.js";
import {
  digestIfPublished,
  localRepositoryPath,
  type PublishSession,
} from "./local-publish.js";
import {
  ensureRegistryForward,
  verifiedRegistryAddress,
} from "./registry-service.js";

export function applicationPath(
  repository: Repository,
  application: string,
): string {
  return join(repository.root, "apps", application);
}

export async function sourceTag(
  repository: Repository,
  runner: Runner,
  application: string,
): Promise<string | undefined> {
  const { hash, dockerfile } = await contextInputs(
    applicationPath(repository, application),
  );
  if (hash === undefined || dockerfile === undefined) {
    return undefined;
  }
  const inputs = await resolveBuildInputs(runner, dockerfile);
  if (inputs === undefined) {
    process.stderr.write(
      `could not resolve the base image of apps/${application}; building without reusing an earlier image\n`,
    );
    return undefined;
  }
  return sourceTagOf(hash, inputs.bases, inputs.platform);
}

export interface SourceLookup {
  source: string | undefined;
  reused: LockedImage | undefined;
}

export async function lookUpSource(
  repository: Repository,
  runner: Runner,
  application: string,
  entry: ImageLockEntry,
  client: PublishSession["client"],
): Promise<SourceLookup> {
  const repositoryPath = localRepositoryPath(entry);
  const address = await verifiedRegistryAddress(repository, runner);
  const lock = (digest: string): LockedImage => ({
    reference: `${address}/${repositoryPath}@${digest}`,
    digest,
    signer: "local-kore-key",
  });
  const source = await sourceTag(repository, runner, application);
  let digest: string | undefined;
  if (source !== undefined) {
    await ensureRegistryForward(repository, runner);
    digest = await digestIfPublished(repositoryPath, client, source);
  }
  return {
    source,
    reused: digest === undefined ? undefined : lock(digest),
  };
}
