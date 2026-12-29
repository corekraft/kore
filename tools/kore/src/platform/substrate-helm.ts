import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { envOption, helmEnv, withAbsoluteChart } from "./helm.js";
import { helmValuesInput } from "./helm-values-input.js";
import { desiredFingerprint, helmReleaseArgs } from "./fingerprint.js";
import { helmRuntime } from "./reconcile.js";
import type { WatchRuns } from "./substrate-watch.js";
import { valuesDescription } from "./substrate-values-description.js";

export interface ReleaseValues {
  path: string;
  text: string;
  current: boolean;
}

export async function upgradeWithValues(
  repository: Repository,
  runner: Runner,
  component: Component,
  values: ReleaseValues,
  watch: WatchRuns | undefined,
): Promise<void> {
  const runtime = await helmRuntime(repository, runner, component);
  const description = values.current
    ? desiredFingerprint(repository, component, runtime)
    : valuesDescription(values.text);
  const input = helmValuesInput(repository, component);
  const run = (guarded: Runner) =>
    guarded.run(
      "helm",
      withAbsoluteChart(repository, component, [
        ...helmReleaseArgs(repository, component, runtime),
        "--values",
        values.path,
        "--description",
        description,
      ]),
      {
        capture: true,
        cwd: repository.root,
        ...envOption(helmEnv(repository, component)),
        ...(input === undefined ? {} : { input }),
      },
    );
  if (watch === undefined) {
    await run(runner);
    return;
  }
  await watch(component, run);
}
