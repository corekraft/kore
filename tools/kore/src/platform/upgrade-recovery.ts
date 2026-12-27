import type { Component, Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { patchFailure } from "./helm-patch.js";
import { recoverRelease } from "./release-recovery.js";

export async function recoverUndeployedRelease(
  repository: Repository,
  runner: Runner,
  component: Component,
  deliveryInstalled = false,
): Promise<boolean> {
  return (
    (await recoverRelease(
      repository,
      runner,
      component,
      undefined,
      deliveryInstalled,
    )) !== "none"
  );
}

export async function upgradeRecovering(
  repository: Repository,
  runner: Runner,
  component: Component,
  upgrade: () => Promise<unknown>,
  deliveryInstalled: boolean,
): Promise<void> {
  try {
    await upgrade();
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    if (
      !(await recoverUndeployedRelease(
        repository,
        runner,
        component,
        deliveryInstalled,
      ))
    ) {
      const patchProblem = await patchFailure(repository, runner, component);
      if (patchProblem) {
        throw new Error(
          `${patchProblem}; helm hid it as "plugin exited with error"`,
        );
      }
      throw error;
    }
    await upgrade();
  }
}
