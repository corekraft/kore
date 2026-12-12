import { createHash } from "node:crypto";
import {
  featureEnabled,
  goldenPathDigestPrFlag,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { describeSigners, isReleaseLock } from "./release-lock.js";

export const releaseLockAssets = [
  "platform-images.lock.json",
  "template-images.lock.json",
  "backstage-image.lock.json",
  "kore-backup-image.lock.json",
  "canary-prober-image.lock.json",
  "platform-charts.lock.json",
] as const;

const releaseTagPattern = /^v\d+\.\d+\.\d+$/;

interface LockDigest {
  asset: string;
  digest: string;
  signer: string;
}

function assertReleaseTag(tag: string): void {
  if (!releaseTagPattern.test(tag)) {
    throw new Error(
      `digest pull request needs a release tag vX.Y.Z, got ${tag}. To fix: pass the tag the release workflow ran from, such as --tag v1.2.3`,
    );
  }
}

function assertFlagOn(repository: Repository): void {
  const { name } = repository.environment;
  if (!featureEnabled(repository.environment, goldenPathDigestPrFlag)) {
    throw new Error(
      `digest pull request needs the flag ${goldenPathDigestPrFlag}, which is off for ${name}, so no release was read. To fix: only harness flag activate turns it on, after a recorded outcome; then rerun kore platform digest-pr`,
    );
  }
}

async function releaseAssetNames(
  runner: Runner,
  root: string,
  tag: string,
): Promise<string[]> {
  const { stdout } = await runner.run(
    "gh",
    ["release", "view", tag, "--json", "assets", "--jq", ".assets[].name"],
    { cwd: root, capture: true },
  );
  return stdout.split("\n").filter((name) => name !== "");
}

async function downloadAsset(
  runner: Runner,
  root: string,
  tag: string,
  asset: string,
): Promise<string> {
  const { stdout } = await runner.run(
    "gh",
    ["release", "download", tag, "--pattern", asset, "--output", "-"],
    { cwd: root, capture: true },
  );
  return stdout;
}

function signedAtTag(lock: unknown, tag: string): boolean {
  const signers = (lock as { authorizedSigners?: unknown }).authorizedSigners;
  return (
    Array.isArray(signers) &&
    signers.every(
      (signer) =>
        typeof signer === "string" && signer.endsWith(`@refs/tags/${tag}`),
    )
  );
}

function lockDigest(tag: string, asset: string, text: string): LockDigest {
  let lock: unknown;
  try {
    lock = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(
        `${asset} of ${tag} is not JSON, so it is not a lock. To fix: attach the lock the release workflow published for ${tag}`,
      );
    }
    throw error;
  }
  if (!isReleaseLock(lock) || !signedAtTag(lock, tag)) {
    throw new Error(
      `${asset} is signed by ${describeSigners(lock)}, which is not release automation at ${tag}; a lock signed on main is never a release lock. To fix: attach the lock the release workflow published for ${tag}`,
    );
  }
  const digest = createHash("sha256").update(text).digest("hex");
  return { asset, digest: `sha256:${digest}`, signer: describeSigners(lock) };
}

function digestPullRequestBody(tag: string, digests: LockDigest[]): string {
  return [
    `Digest pull request for release ${tag}`,
    "",
    "The release lock set, one line per lock asset:",
    "",
    ...digests.map(
      ({ asset, digest, signer }) =>
        `- ${asset}: ${digest}, signed by ${signer}`,
    ),
  ].join("\n");
}

export async function shadowDigestPullRequest(
  runner: Runner,
  repository: Repository,
  tag: string,
): Promise<string> {
  assertFlagOn(repository);
  assertReleaseTag(tag);
  const { root } = repository;
  const present = await releaseAssetNames(runner, root, tag);
  const missing = releaseLockAssets.filter((asset) => !present.includes(asset));
  if (missing.length > 0) {
    throw new Error(
      `release ${tag} is missing ${missing.join(", ")}, and a digest pull request needs all six lock assets. To fix: wait for the release workflow to attach them, or use a release that carries all six`,
    );
  }
  const digests = await Promise.all(
    releaseLockAssets.map(async (asset) =>
      lockDigest(tag, asset, await downloadAsset(runner, root, tag, asset)),
    ),
  );
  return digestPullRequestBody(tag, digests);
}
