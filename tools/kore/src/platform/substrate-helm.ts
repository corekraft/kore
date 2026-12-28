import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { envOption, helmEnv, withAbsoluteChart } from "./helm.js";
import { desiredFingerprint, helmReleaseArgs } from "./fingerprint.js";
import { helmRuntime } from "./reconcile.js";

export async function upgradeWithValues(
  repository: Repository,
  runner: Runner,
  component: Component,
  valuesFile: string,
): Promise<void> {
  const runtime = await helmRuntime(repository, runner, component);
  await runner.run(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmReleaseArgs(repository, component, runtime),
      "--values",
      valuesFile,
      "--description",
      desiredFingerprint(repository, component, runtime),
    ]),
    {
      capture: true,
      cwd: repository.root,
      ...envOption(helmEnv(repository, component)),
    },
  );
}
