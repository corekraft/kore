import type { Repository } from "../config/index.js";
import { retainedResources } from "../cluster/index.js";
import { recoverRelease } from "../platform/index.js";
import type { Runner } from "../runtime/index.js";

export async function cleanupInterruptedReleases(
  repository: Repository,
  runner: Runner,
  name: string,
): Promise<void> {
  const timeout = "10m";
  await recoverRelease(
    repository,
    runner,
    { name: `${name}-resources`, namespace: name, timeout },
    async () => {
      const retained = await retainedResources(repository, runner, name);
      if (retained.length) {
        throw new Error(
          `release ${name}-resources never deployed, but retained data exists in namespace ${name} (${retained.join(", ")}) and uninstalling the release would delete its claim. Keep the data: run kore data export --environment ${repository.environment.name}, then remove the failed release by hand once the export is verified, or run kore app up again after fixing the cause`,
        );
      }
    },
  );
  await recoverRelease(repository, runner, { name, namespace: name, timeout });
}
