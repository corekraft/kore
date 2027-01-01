import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  absolute,
  componentGatedOff,
  featureEnabled,
  orderedComponents,
  renderSkipsFlagOffFlag,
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
import { helmValuesInput } from "./helm-values-input.js";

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
  chartCache?: string | undefined;
  throwawayAdminPassword?: string;
}

const throwawayAdminChart = "grafana";
const throwawayAdminSecret = "grafana";

function throwawayValues(
  component: Component,
  password: string | undefined,
): string | undefined {
  if (password === undefined || component.name !== throwawayAdminChart) {
    return undefined;
  }
  return `admin:\n  existingSecret: ${throwawayAdminSecret}\n  userKey: admin-user\n  passwordKey: admin-password\n`;
}

function validateThrowawayPassword(options: RenderOptions): void {
  if (options.throwawayAdminPassword === undefined) {
    return;
  }
  if (!options.offline) {
    throw new Error(
      "a throwaway admin password needs an offline render, so it never reaches a cluster",
    );
  }
  if (options.throwawayAdminPassword === "") {
    throw new Error(
      "the throwaway admin password is empty: set throwawayAdminPassword to a non-empty value, or leave it unset",
    );
  }
}

async function renderChart(
  repository: Repository,
  runner: Runner,
  component: Component,
  target: string | undefined,
  options: RenderOptions,
): Promise<string> {
  const values = throwawayValues(component, options.throwawayAdminPassword);
  const input = helmValuesInput(repository, component, values);
  const result = await runner.run(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component, values !== undefined, {
        chartCache: options.chartCache,
      }),
    ),
    {
      capture: true,
      cwd: repository.root,
      ...envOption(helmEnv(repository, component)),
      ...(input === undefined ? {} : { input }),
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

function skippedByRender(
  environment: Repository["environment"],
  component: Component,
): boolean {
  return (
    featureEnabled(environment, renderSkipsFlagOffFlag) &&
    component.featureFlag !== undefined &&
    !featureEnabled(environment, component.featureFlag)
  );
}

const flagDarkComponents = new Set<string>([
  "kore-platform-canary",
  "kore-agent-runtime",
  "kore-grants-certificate",
]);

function omittedFromRender(
  repository: Repository,
  component: Component,
): boolean {
  return (
    flagDarkComponents.has(component.name) &&
    componentGatedOff(repository.environment, component)
  );
}

export async function platformRender(
  repository: Repository,
  runner: Runner,
  outputDirectory?: string,
  options: RenderOptions = {},
): Promise<void> {
  validateThrowawayPassword(options);
  const target = outputDirectory
    ? absolute(repository, outputDirectory)
    : undefined;
  if (target) {
    await mkdir(target, { recursive: true });
  }
  const composed = await composeSuborgDelivery(repository, runner);
  for (const component of orderedComponents(composed.catalog)) {
    if (
      skippedByRender(composed.environment, component) ||
      omittedFromRender(composed, component)
    ) {
      continue;
    }
    if (component.kind === "manifest") {
      if (!options.offline) {
        await validateManifest(composed, runner, component);
      }
    } else {
      const rendered = await renderChart(
        composed,
        runner,
        component,
        target,
        options,
      );
      if (!options.offline) {
        await validateRendered(runner, rendered);
      }
    }
  }
}
