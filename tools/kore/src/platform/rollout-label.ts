import {
  featureEnabled,
  platformRolloutRemoveFlag,
  type Component,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import type { ReconcileOptions } from "./fail-fast.js";

export async function rolloutLabelArgs(
  repository: Repository,
  runner: Runner,
  component: Component,
  watch: ReconcileOptions,
): Promise<string[]> {
  if (
    watch.onHost !== true ||
    !featureEnabled(repository.environment, platformRolloutRemoveFlag) ||
    component.kind === "manifest"
  ) {
    return [];
  }
  try {
    await runner.run(
      "helm",
      [
        "status",
        component.name,
        "--namespace",
        component.namespace,
        "--kube-context",
        repository.environment.kubeContext,
        "--output",
        "json",
      ],
      { capture: true },
    );
    return [];
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    if (/release: not found/.test(error.result.stderr)) {
      return ["--labels", "kore.dev/added-by=rollout-timer"];
    }
    process.stderr.write(
      `warning: helm status for release ${component.name} in namespace ${component.namespace} failed with ${error.constructor.name}, so this run adds no label to it and goes on. Run helm status ${component.name} --namespace ${component.namespace} to see the cause.\n`,
    );
    return [];
  }
}
