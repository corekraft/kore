import { CommandError, type Runner } from "../runtime/index.js";

export const integrationFailedAsset = "integration-failed";

const releaseSubject =
  /^https:\/\/github\.com\/([^/]+\/[^/]+)\/\.github\/workflows\/[^@]+@refs\/tags\/(v\d+\.\d+\.\d+)$/;

function commandCause(error: unknown): string {
  if (!(error instanceof CommandError)) {
    throw error;
  }
  return error.result.stderr.trim() || error.message;
}

function assetNames(stdout: string): string[] {
  const release: unknown = JSON.parse(stdout);
  const assets =
    typeof release === "object" && release !== null && "assets" in release
      ? release.assets
      : undefined;
  if (!Array.isArray(assets)) {
    return [];
  }
  return assets.flatMap((asset: unknown) =>
    typeof asset === "object" &&
    asset !== null &&
    "name" in asset &&
    typeof asset.name === "string"
      ? [asset.name]
      : [],
  );
}

export async function integrationFailureOf(
  runner: Runner,
  subject: string,
): Promise<string | undefined> {
  const match = releaseSubject.exec(subject);
  const repository = match?.[1];
  const tag = match?.[2];
  if (repository === undefined || tag === undefined) {
    return undefined;
  }
  try {
    const viewed = await runner.run("gh", [
      "release",
      "view",
      tag,
      "--repo",
      repository,
      "--json",
      "assets",
    ]);
    if (!assetNames(viewed.stdout).includes(integrationFailedAsset)) {
      return undefined;
    }
    const mark = await runner.run("gh", [
      "release",
      "download",
      tag,
      "--repo",
      repository,
      "--pattern",
      integrationFailedAsset,
      "--output",
      "-",
    ]);
    return `integration failed for release ${tag} of ${repository}, failed run ${mark.stdout.trim()}. To fix: deploy a release whose integration passed, or fix main, release again and deploy that release`;
  } catch (error) {
    return `cannot read release ${tag} of ${repository} to check its ${integrationFailedAsset} mark: ${commandCause(error)}. To fix: run gh auth login, or publish the release, then rerun kore images verify-release`;
  }
}
