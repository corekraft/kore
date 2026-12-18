import { join } from "node:path";
import type { Repository } from "../config/index.js";
import type { TagGit } from "./git-tags.js";
import { lastRolledOutTag, writePlatformState } from "./platform-state.js";
import {
  readReleaseFilesAtTag,
  type ReleaseFilePaths,
} from "./rollout-backup-before.js";
import type { ReleaseFiles } from "./rollout-backup-gate-pins.js";

export interface RolloutHead {
  tag: string | undefined;
  treeClean: boolean;
}

export function recordedTag(head: RolloutHead): string | undefined {
  return head.treeClean ? head.tag : undefined;
}

export async function recordRolledOutTag(
  repository: Repository,
  head: RolloutHead,
): Promise<void> {
  await writePlatformState(repository, "ready", recordedTag(head));
}

export async function headOf(tags: TagGit): Promise<RolloutHead> {
  try {
    return {
      tag: await tags.currentTag(),
      treeClean: await tags.treeClean(),
    };
  } catch (error) {
    console.warn(
      `The rolled-out head could not be read, so no tag is recorded and the next rollout runs the full backup gate: ${errorText(error)}`,
    );
    return { tag: undefined, treeClean: false };
  }
}

export async function recordRolledOutHead(
  repository: Repository,
  tags: TagGit,
): Promise<void> {
  await recordRolledOutTag(repository, await headOf(tags));
}

const releaseFilesInRepository = {
  catalogVersions: "infra/catalog/versions.yaml",
  openbaoValues: "infra/environments/common/values/openbao.yaml",
  openbaoMirrorValues: "infra/environments/vps/values/mirror/openbao.yaml",
  k3sDefaults: "infra/hosts/vps/roles/k3s/defaults/main.yaml",
};

export function releasePaths(
  repository: Repository,
  chartLock: string | undefined,
): ReleaseFilePaths {
  const at = (path: string) => join(repository.root, path);
  return {
    platformChartsLock: chartLock,
    catalogVersions: at(releaseFilesInRepository.catalogVersions),
    openbaoValues: at(releaseFilesInRepository.openbaoValues),
    openbaoMirrorValues: at(releaseFilesInRepository.openbaoMirrorValues),
    k3sDefaults: at(releaseFilesInRepository.k3sDefaults),
  };
}

const releaseFilesAtTagPaths: ReleaseFilePaths = {
  ...releaseFilesInRepository,
  platformChartsLock: undefined,
};

export async function previousReleaseFiles(
  repository: Repository,
  tags: TagGit,
): Promise<ReleaseFiles | undefined> {
  const tag = await lastRolledOutTag(repository);
  if (tag === undefined) {
    return undefined;
  }
  try {
    return await readReleaseFilesAtTag(
      tag,
      releaseFilesAtTagPaths,
      tags.readAtTag,
    );
  } catch (error) {
    console.warn(
      `The BEFORE release files at ${tag} could not be read, so the backup gate runs with no BEFORE files: ${errorText(error)}`,
    );
    return undefined;
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
