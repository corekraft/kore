import { createHash } from "node:crypto";
import { writeFile as writeTextFile } from "node:fs/promises";
import { join } from "node:path";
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

export const digestFilePath = "infra/environments/nonprod/release-digests.json";

const syncWavesFlag = "argocd-core-sync-waves";
const releaseTagPattern = /^v\d+\.\d+\.\d+$/;
const digestPattern = /^sha256:[0-9a-f]{64}$/;

interface LockDigest {
  asset: string;
  digest: string;
  signer: string;
}

interface DigestEntry {
  ref: string;
  digest: string;
  asset: string;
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

function assertNonprodWriteAllowed(repository: Repository): void {
  const { name } = repository.environment;
  if (name !== "nonprod") {
    throw new Error(
      `digest file applies to nonprod only, and this run is for ${name}. To fix: run kore platform digest-pr --write --environment nonprod`,
    );
  }
  if (!featureEnabled(repository.environment, syncWavesFlag)) {
    throw new Error(
      `digest file needs the flag ${syncWavesFlag}, which is off for ${name}, so no release was read and no file was written. To fix: only harness flag activate turns it on, after a recorded outcome; then rerun kore platform digest-pr --write`,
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

async function readReleaseLocks(
  runner: Runner,
  root: string,
  tag: string,
): Promise<Record<string, string>> {
  const present = await releaseAssetNames(runner, root, tag);
  const missing = releaseLockAssets.filter((asset) => !present.includes(asset));
  if (missing.length > 0) {
    throw new Error(
      `release ${tag} is missing ${missing.join(", ")}, and a digest pull request needs all six lock assets. To fix: wait for the release workflow to attach them, or use a release that carries all six`,
    );
  }
  const texts = await Promise.all(
    releaseLockAssets.map(
      async (asset) =>
        [asset, await downloadAsset(runner, root, tag, asset)] as const,
    ),
  );
  return Object.fromEntries(texts);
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

function parseSignedLock(tag: string, asset: string, text: string): unknown {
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
  return lock;
}

function lockDigest(tag: string, asset: string, text: string): LockDigest {
  const lock = parseSignedLock(tag, asset, text);
  const digest = createHash("sha256").update(text).digest("hex");
  return { asset, digest: `sha256:${digest}`, signer: describeSigners(lock) };
}

function digestEntries(
  tag: string,
  asset: string,
  lock: unknown,
): [string, DigestEntry][] {
  const entries = (lock as { entries?: unknown }).entries;
  const named =
    typeof entries === "object" && entries !== null
      ? Object.entries(entries)
      : [];
  if (named.length === 0) {
    throw new Error(
      `${asset} of ${tag} names no entry, so it holds no digest. To fix: attach the lock the release workflow published for ${tag}`,
    );
  }
  return named.map(([name, entry]) => {
    const fields = (entry ?? {}) as Record<string, unknown>;
    if (
      typeof fields["digest"] !== "string" ||
      !digestPattern.test(fields["digest"])
    ) {
      throw new Error(
        `${asset} entry ${name} has no sha256 digest. To fix: attach the lock the release workflow published for ${tag}`,
      );
    }
    const ref = [fields["image"], fields["chart"]].find(
      (value): value is string => typeof value === "string",
    );
    if (ref === undefined) {
      throw new Error(
        `${asset} entry ${name} names no image or chart. To fix: attach the lock the release workflow published for ${tag}`,
      );
    }
    return [name, { ref, digest: fields["digest"], asset }];
  });
}

export function digestFileText(
  tag: string,
  locks: Record<string, string>,
): string {
  const entries: Record<string, DigestEntry> = {};
  for (const asset of releaseLockAssets) {
    const lock = parseSignedLock(tag, asset, locks[asset] ?? "");
    for (const [name, entry] of digestEntries(tag, asset, lock)) {
      if (Object.hasOwn(entries, name)) {
        throw new Error(
          `entry ${name} is in both ${entries[name]!.asset} and ${asset}, and a digest file names each chart and image once. To fix: attach the lock set the release workflow published for ${tag}`,
        );
      }
      entries[name] = entry;
    }
  }
  const sorted = Object.fromEntries(
    Object.keys(entries)
      .sort()
      .map((name) => [name, entries[name]]),
  );
  return `${JSON.stringify({ version: 1, release: tag, entries: sorted }, null, 2)}\n`;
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
  const locks = await readReleaseLocks(runner, repository.root, tag);
  const digests = releaseLockAssets.map((asset) =>
    lockDigest(tag, asset, locks[asset] ?? ""),
  );
  return digestPullRequestBody(tag, digests);
}

export async function writeDigestPullRequestFile(
  runner: Runner,
  repository: Repository,
  tag: string,
  writeFile: (path: string, text: string) => Promise<void> = writeTextFile,
): Promise<string> {
  assertNonprodWriteAllowed(repository);
  assertReleaseTag(tag);
  const locks = await readReleaseLocks(runner, repository.root, tag);
  const text = digestFileText(tag, locks);
  const path = join(repository.root, digestFilePath);
  await writeFile(path, text);
  return path;
}
