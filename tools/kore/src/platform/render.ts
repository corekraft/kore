import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  absolute,
  orderedComponents,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { redactManifest } from "./render-redaction.js";
import { composeSuborgDelivery } from "./suborg-delivery.js";
import {
  envOption,
  helmEnv,
  helmTemplateArgs,
  manifestSource,
  withAbsoluteChart,
} from "./helm.js";

async function validateManifest(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  await runner.run(
    "kubectl",
    [
      "apply",
      "--dry-run=client",
      "--validate=false",
      "--recursive",
      "--filename",
      manifestSource(repository, component),
    ],
    { capture: true, cwd: repository.root },
  );
}

export interface RenderOptions {
  offline?: boolean;
}

async function renderChart(
  repository: Repository,
  runner: Runner,
  component: Component,
  target: string | undefined,
): Promise<string> {
  const result = await runner.run(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    {
      capture: true,
      cwd: repository.root,
      ...envOption(helmEnv(repository, component)),
    },
  );
  if (target) {
    await writeFile(
      join(target, `${component.name}.yaml`),
      redactManifest(result.stdout),
      {
        mode: 0o600,
      },
    );
  }
  return result.stdout;
}

async function validateRendered(
  runner: Runner,
  rendered: string,
): Promise<void> {
  await runner.run(
    "kubectl",
    ["apply", "--dry-run=client", "--validate=false", "--filename", "-"],
    { capture: true, input: rendered },
  );
}

export async function platformRender(
  repository: Repository,
  runner: Runner,
  outputDirectory?: string,
  options: RenderOptions = {},
): Promise<void> {
  const target = outputDirectory
    ? absolute(repository, outputDirectory)
    : undefined;
  if (target) {
    await mkdir(target, { recursive: true });
  }
  const composed = await composeSuborgDelivery(repository, runner);
  for (const component of orderedComponents(composed.catalog)) {
    if (component.kind === "manifest") {
      if (!options.offline) {
        await validateManifest(composed, runner, component);
      }
    } else {
      const rendered = await renderChart(composed, runner, component, target);
      if (!options.offline) {
        await validateRendered(runner, rendered);
      }
    }
  }
}
