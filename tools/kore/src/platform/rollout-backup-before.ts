import type { TagFileReader } from "./git-tags.js";
import type { ReleaseFiles } from "./rollout-backup-gate-pins.js";

export type ReleaseFilePaths = Record<keyof ReleaseFiles, string | undefined>;

export async function readReleaseFilesAtTag(
  tag: string,
  paths: ReleaseFilePaths,
  readAtTag: TagFileReader,
): Promise<ReleaseFiles | undefined> {
  const read = (path: string | undefined) =>
    path === undefined ? Promise.resolve(undefined) : readAtTag(tag, path);
  const [
    platformChartsLock,
    catalogVersions,
    openbaoValues,
    openbaoMirrorValues,
    k3sDefaults,
  ] = await Promise.all([
    read(paths.platformChartsLock),
    read(paths.catalogVersions),
    read(paths.openbaoValues),
    read(paths.openbaoMirrorValues),
    read(paths.k3sDefaults),
  ]);
  const files = {
    platformChartsLock,
    catalogVersions,
    openbaoValues,
    openbaoMirrorValues,
    k3sDefaults,
  };
  return Object.values(files).every((text) => text === undefined)
    ? undefined
    : files;
}
