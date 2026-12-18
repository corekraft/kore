import { backedUpDatabases, restorable } from "../cluster/index.js";
import {
  featureEnabled,
  platformRecoveryHoldFlag,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { tagGit, type TagGit } from "./git-tags.js";
import { platformPreflight, type PreflightLocks } from "./preflight.js";
import { refuseRecover } from "./recovery-hold-refusal.js";
import {
  guardRollout,
  readReleaseFiles,
  type OnDemandBackup,
} from "./rollout-backup-gate.js";
import {
  previousReleaseFiles,
  recordRolledOutHead,
  releasePaths,
} from "./rollout-release-tag.js";

export interface PlatformUpGatedInput {
  repository: Repository;
  runner: Runner;
  locks: PreflightLocks;
  onHost?: boolean;
  recover?: boolean;
  tags?: TagGit;
  up: (options?: { onHost: boolean }) => Promise<void>;
}

async function takeOnDemandBackup(subject: string): Promise<OnDemandBackup> {
  return {
    ok: false,
    reason: `the on-demand backup of ${subject} is not built yet: it is built by #1649, so every rollout refuses until then, because no previous release pins are recorded; turn database-backups off in the environment overlay, or wait for #1649`,
  };
}

export async function platformUpGated(
  input: PlatformUpGatedInput,
): Promise<void> {
  const { repository, runner, locks, onHost, recover, up } = input;
  const tags = input.tags ?? tagGit(repository, runner);
  const run = () => up({ onHost: onHost === true });
  if (
    recover === true &&
    featureEnabled(repository.environment, platformRecoveryHoldFlag)
  ) {
    refuseRecover(repository);
  }
  await platformPreflight(repository, runner, locks, {
    onHost: onHost === true,
  });
  if (featureEnabled(repository.environment, "database-backups")) {
    await guardRollout(
      {
        environment: repository.environment,
        before: await previousReleaseFiles(repository, tags),
        after: await readReleaseFiles(
          releasePaths(repository, locks.chartLock),
        ),
        databases: await backedUpDatabases(repository, runner),
        restorable,
        takeOnDemandBackup,
      },
      run,
    );
  } else {
    await run();
  }
  await recordRolledOutHead(repository, tags);
}
