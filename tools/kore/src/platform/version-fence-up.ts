import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { requireRecordedAncestor } from "./version-fence-compare.js";
import {
  noRecordNote,
  platformUpVersionFenceFlag,
  readRecordedCommit,
} from "./version-fence-read.js";
import { readResetMarker, resetNote } from "./version-fence-reset.js";

const fencedOverlays: readonly string[] = ["nonprod", "prod"];

export async function checkVersionFence(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  if (!featureEnabled(repository.environment, platformUpVersionFenceFlag)) {
    return undefined;
  }
  const overlay = repository.environment.name;
  if (!fencedOverlays.includes(overlay)) {
    return `version fence check did not run on ${overlay}: it checks only nonprod and prod. platform up goes on without it.`;
  }
  const recorded = await readRecordedCommit(repository, runner);
  if (recorded === undefined) {
    return await noRecordNote(repository, runner);
  }
  const marker = await readResetMarker(repository);
  if (marker?.recordedCommit === recorded) {
    return resetNote(repository, marker);
  }
  await requireRecordedAncestor(repository, runner, recorded);
  return undefined;
}
