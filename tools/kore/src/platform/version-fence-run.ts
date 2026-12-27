import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { tagGit } from "./git-tags.js";
import { git } from "./kore-repository.js";
import type { DeliveryLocks } from "./platform-delivery.js";
import { readLockRecord } from "./version-fence-lock.js";
import { platformUpVersionFenceFlag } from "./version-fence-read.js";
import type {
  LockDigestEntry,
  VersionRecordInput,
} from "./version-fence-write.js";

export async function readRunVersion(
  repository: Repository,
  runner: Runner,
  locks: DeliveryLocks,
): Promise<VersionRecordInput | undefined> {
  if (!featureEnabled(repository.environment, platformUpVersionFenceFlag)) {
    return undefined;
  }
  const commit = await git(repository, runner, ["rev-parse", "HEAD"]);
  const lockDigests: LockDigestEntry[] = [];
  let tag: string | undefined;
  for (const path of [locks.chartLock, locks.templateLock]) {
    if (path === undefined) {
      continue;
    }
    const record = await readLockRecord(path);
    lockDigests.push(record.entry);
    tag ??= record.tag;
  }
  tag ??= await tagGit(repository, runner).currentTag();
  if (tag === undefined) {
    throw new Error(
      "platform up cannot name the release tag for the version record: no loaded lock names a release tag, and the checkout is at no tag. Check out the release tag, such as git checkout v1.2.3, then rerun platform up.",
    );
  }
  return { commit, tag, lockDigests };
}
