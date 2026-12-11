import type { PathGetter } from "./github-facts.js";
import { HostUpdateReadError } from "./read-error.js";

export interface RolloutRelease {
  tag: string;
  chartsLockDigest: string;
  imagesLockDigest: string;
}

const RELEASE_TAG = /^v\d+\.\d+\.\d+$/;
const CHART_LOCK_ASSET = "platform-charts.lock.json";
const IMAGE_LOCK_ASSET = "platform-images.lock.json";

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

function lockDigest(
  assets: readonly unknown[],
  name: string,
  tag: string,
): string {
  const asset = assets
    .map(record)
    .find((candidate) => candidate?.["name"] === name);
  if (asset === undefined) {
    throw new HostUpdateReadError(
      `the newest release ${tag} has no ${name} asset. Attach both lock files to the release, then rerun.`,
    );
  }
  const digest = asset["digest"];
  if (typeof digest !== "string" || digest === "") {
    throw new HostUpdateReadError(
      `the ${name} asset of release ${tag} has no digest. Re-upload the asset, then rerun.`,
    );
  }
  return digest;
}

export async function readRolloutRelease(
  get: PathGetter,
  repo: string,
): Promise<RolloutRelease> {
  const answer = record(
    await get(`repos/${repo}/releases/latest`, "the newest release"),
  );
  if (answer === undefined) {
    throw new HostUpdateReadError(
      "gh returned no release object for the newest release; rerun the command.",
    );
  }
  const tag = answer["tag_name"];
  if (typeof tag !== "string" || !RELEASE_TAG.test(tag)) {
    throw new HostUpdateReadError(
      `the newest release tag ${String(tag)} is not vX.Y.Z. Publish the release under a vX.Y.Z tag, then rerun.`,
    );
  }
  const assets = Array.isArray(answer["assets"]) ? answer["assets"] : [];
  return {
    tag,
    chartsLockDigest: lockDigest(assets, CHART_LOCK_ASSET, tag),
    imagesLockDigest: lockDigest(assets, IMAGE_LOCK_ASSET, tag),
  };
}
