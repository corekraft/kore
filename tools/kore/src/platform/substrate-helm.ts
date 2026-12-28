import { createHash } from "node:crypto";
import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { envOption, helmEnv, withAbsoluteChart } from "./helm.js";
import { desiredFingerprint, helmReleaseArgs } from "./fingerprint.js";
import { helmRuntime } from "./reconcile.js";

export interface ReleaseValues {
  path: string;
  text: string;
  current: boolean;
}

export function valuesDescription(text: string): string {
  const digest = createHash("sha256").update(text).digest("hex");
  return `kore substrate values sha256:${digest}`;
}

export async function upgradeWithValues(
  repository: Repository,
  runner: Runner,
  component: Component,
  values: ReleaseValues,
): Promise<void> {
  const runtime = await helmRuntime(repository, runner, component);
  const description = values.current
    ? desiredFingerprint(repository, component, runtime)
    : valuesDescription(values.text);
  await runner.run(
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
    },
  );
}
