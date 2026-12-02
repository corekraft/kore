import type { Repository } from "../config/index.js";
import type { LockedImage } from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { converge, type AppUpOptions } from "./converge.js";

export type { AppUpOptions };
import { resolveImage } from "./image-source.js";

export async function appUpRelease(
  repository: Repository,
  runner: Runner,
  name: string,
  lockPath?: string,
  options: AppUpOptions = {},
): Promise<void> {
  await converge(
    repository,
    runner,
    name,
    await resolveImage(
      repository,
      name,
      undefined,
      options.publicKey,
      lockPath,
    ),
    options,
  );
}

export async function appUp(
  repository: Repository,
  runner: Runner,
  name: string,
  imageOverride?: LockedImage,
  options: AppUpOptions = {},
): Promise<void> {
  await converge(
    repository,
    runner,
    name,
    await resolveImage(repository, name, imageOverride, options.publicKey),
    options,
  );
}
