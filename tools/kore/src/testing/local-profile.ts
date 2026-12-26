import { assertExpectedCluster } from "../cluster/index.js";
import { findRoot, loadRepository, type Repository } from "../config/index.js";
import {
  liveEnvironment,
  ProcessRunner,
  type Runner,
} from "../runtime/index.js";

export async function assertLocalProfile(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  if (repository.environment.provider !== "k3d") {
    throw new Error(
      "This step runs on the local profile only. Set `KORE_LIVE_ENVIRONMENT=local`, or leave it unset, and run the step again. A run on another environment needs its own decision and its own step.",
    );
  }
  await assertExpectedCluster(repository, runner);
}

export interface LocalSetup {
  repository: Repository;
  runner: Runner;
}

export async function localSetup(
  repository?: Repository,
  runner: Runner = new ProcessRunner(),
): Promise<LocalSetup> {
  const loaded =
    repository ?? (await loadRepository(liveEnvironment(), await findRoot()));
  await assertLocalProfile(loaded, runner);
  return { repository: loaded, runner };
}
