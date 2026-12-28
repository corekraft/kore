import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { openApplicationAdmission } from "./bootstrap.js";
import { enrollPlatformNamespaces } from "./enrollment.js";
import { writePlatformState } from "./platform-state.js";
import { startAgentSubstrateOnUp } from "./substrate-up.js";

export async function finishPlatformUp(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  await startAgentSubstrateOnUp(repository, runner);
  await enrollPlatformNamespaces(repository, runner);
  await openApplicationAdmission(repository, runner);
  await writePlatformState(repository, "ready");
}
