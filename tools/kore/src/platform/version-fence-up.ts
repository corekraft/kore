import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { requireRecordedAncestor } from "./version-fence-compare.js";
import {
  noRecordNote,
  platformUpVersionFenceFlag,
  readRecordedCommit,
} from "./version-fence-read.js";

const fencedOverlays: readonly string[] = ["nonprod", "prod"];

export async function checkVersionFence(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  if (
    !fencedOverlays.includes(repository.environment.name) ||
    !featureEnabled(repository.environment, platformUpVersionFenceFlag)
  ) {
    return undefined;
  }
  const recorded = await readRecordedCommit(repository, runner);
  if (recorded === undefined) {
    return await noRecordNote(repository, runner);
  }
  await requireRecordedAncestor(repository, runner, recorded);
  return undefined;
}
