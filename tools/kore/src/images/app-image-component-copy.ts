import { CommandError, type Runner } from "../runtime/index.js";
import type { AppImageComponent, AppImageService } from "./app-image-lock.js";
import { forwardAddress } from "./registry-name.js";

const unknownManifestPattern = /MANIFEST_UNKNOWN|manifest unknown/;

export function appImageTargetRepository(repository: string): string {
  return `${forwardAddress}/${repository.replace(/^ghcr\.io\//, "")}`;
}

export async function copyAppImageComponent(
  runner: Runner,
  name: keyof AppImageService["components"],
  component: AppImageComponent,
  env: NodeJS.ProcessEnv,
): Promise<boolean> {
  const source = component.repository;
  const target = appImageTargetRepository(source);
  const digest = component.digest;
  const hex = digest.slice("sha256:".length);
  let copied = false;

  if (
    (await craneDigest(runner, name, `${target}@${digest}`, env)) !== digest
  ) {
    await craneCopy(
      runner,
      name,
      `${source}@${digest}`,
      `${target}@${digest}`,
      env,
    );
    copied = true;
  }

  const tags = [`sha256-${hex}.sig`, `sha256-${hex}.att`, `sha256-${hex}`];
  let tagsAtSource = 0;
  for (const tag of tags) {
    const sourceDigest = await craneDigest(
      runner,
      name,
      `${source}:${tag}`,
      env,
    );
    if (sourceDigest === undefined) {
      continue;
    }
    tagsAtSource += 1;
    if (
      (await craneDigest(runner, name, `${target}:${tag}`, env)) !==
      sourceDigest
    ) {
      await craneCopy(
        runner,
        name,
        `${source}:${tag}`,
        `${target}:${tag}`,
        env,
      );
      copied = true;
    }
  }

  if (tagsAtSource === 0) {
    throw new Error(
      `No tag of the ${name} image ${digest} is at ${source}. Its signature and attestations are pushed with the image: check the image at its source, then run the copy again.`,
    );
  }
  return copied;
}

async function craneDigest(
  runner: Runner,
  name: keyof AppImageService["components"],
  reference: string,
  env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
  try {
    return (
      await runner.run("crane", ["digest", reference], { env })
    ).stdout.trim();
  } catch (error) {
    if (
      error instanceof CommandError &&
      unknownManifestPattern.test(error.result.stderr)
    ) {
      return undefined;
    }
    throw componentFailure(name, error);
  }
}

async function craneCopy(
  runner: Runner,
  name: keyof AppImageService["components"],
  from: string,
  to: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  try {
    await runner.run("crane", ["copy", from, to], { env });
  } catch (error) {
    throw componentFailure(name, error);
  }
}

function componentFailure(
  name: keyof AppImageService["components"],
  error: unknown,
): unknown {
  if (!(error instanceof CommandError)) {
    return error;
  }
  return new Error(
    `Copying the ${name} image failed: ${error.result.stderr.trim() || error.result.stdout.trim()}. Check the login to each registry and the network to it, then run the copy again.`,
    { cause: error },
  );
}
