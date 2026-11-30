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
import { composePlatformDelivery } from "./platform-delivery.js";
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

/**
 * The options of a render. Offline renders without a cluster: no kubectl call at
 * all. The two locks are the ones `up` takes; each is read while its release is
 * installed, so a render of such an environment refuses a missing one.
 */
export interface RenderOptions {
  offline?: boolean;
  chartLock?: string | undefined;
  templateLock?: string | undefined;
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

/** Validates a rendered chart with a client dry-run; the cluster-free render never calls this. */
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

/**
 * Renders the platform's components. The default render validates each one with
 * a kubectl client dry-run. The offline render makes no cluster call: it renders
 * each chart the same way and skips the kubectl step, and skips a manifest
 * component, which nothing but that step reads.
 */
export async function platformRender(
  repository: Repository,
  runner: Runner,
  outputDirectory?: string,
  options: RenderOptions = {},
): Promise<void> {
  // The render composes what up composes, through the same composition, so a read-only render hands each chart the same values (issues 1553 and 2483).
  // Composing first means a refused lock creates no output directory and templates no chart.
  const composed = await composePlatformDelivery(repository, runner, {
    chartLock: options.chartLock,
    templateLock: options.templateLock,
  });
  const target = outputDirectory
    ? absolute(repository, outputDirectory)
    : undefined;
  if (target) {
    await mkdir(target, { recursive: true });
  }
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
