import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import {
  absolute,
  externalDnsSecretVersionArgs,
  type Component,
  type Repository,
} from "../config/index.js";
import { helmUpgradeArgs } from "./helm.js";
import { helmValuesInput } from "./helm-values-input.js";
import { substrateStartApplies } from "./substrate-start.js";
import { substrateReleaseNames } from "./substrate-values-description.js";

export interface HelmRuntime {
  secretVersion?: string | undefined;
  setupVersion?: string | undefined;
  apiAddressVersion?: string | undefined;
}

export function helmRuntimeArgs(
  component: Component,
  runtime: HelmRuntime,
): string[] {
  return [
    ...(runtime.secretVersion === undefined
      ? []
      : externalDnsSecretVersionArgs(component.name, runtime.secretVersion)),
    ...(runtime.setupVersion === undefined
      ? []
      : ["--set-string", `substrateSetupVersion=${runtime.setupVersion}`]),
    ...(runtime.apiAddressVersion === undefined
      ? []
      : [
          "--set-string",
          `kubernetesApiAddressVersion=${runtime.apiAddressVersion}`,
        ]),
  ];
}

export function helmInputOption(
  repository: Repository,
  component: Component,
): { input?: string } {
  const input = helmValuesInput(repository, component);
  return input === undefined ? {} : { input };
}

export function helmReleaseArgs(
  repository: Repository,
  component: Component,
  runtime: HelmRuntime = {},
): string[] {
  const args = [
    ...helmUpgradeArgs(repository, component),
    ...helmRuntimeArgs(component, runtime),
  ];
  return substrateReleaseNames.has(component.name) &&
    substrateStartApplies(repository.environment)
    ? args.filter((arg) => arg !== "--rollback-on-failure")
    : args;
}

const prefix = "kore desired-state sha256:";

function chartFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? chartFiles(join(directory, entry.name))
        : [join(directory, entry.name)],
    )
    .sort();
}

export function argsFingerprint(
  args: readonly string[],
  chartDirectory?: string,
  stdinValues?: string,
): string {
  const hash = createHash("sha256");
  const part = (label: string, value: string | Buffer) =>
    hash.update(`${label}\0${value.length}\0`).update(value).update("\0");
  args.forEach((arg, index) => {
    if (arg === "--values") {
      return;
    }
    if (args[index - 1] === "--values") {
      if (arg === "-") {
        part("values", stdinValues ?? "missing");
        return;
      }
      part("values", existsSync(arg) ? readFileSync(arg) : "missing");
      return;
    }
    part("arg", arg);
  });
  if (
    chartDirectory !== undefined &&
    existsSync(chartDirectory) &&
    statSync(chartDirectory).isDirectory()
  ) {
    for (const file of chartFiles(chartDirectory)) {
      part("file", relative(chartDirectory, file));
      part("content", readFileSync(file));
    }
  }
  return `${prefix}${hash.digest("hex")}`;
}

export function desiredFingerprint(
  repository: Repository,
  component: Component,
  runtime: HelmRuntime = {},
): string {
  return argsFingerprint(
    helmReleaseArgs(repository, component, runtime),
    component.kind === "local-chart"
      ? absolute(repository, component.chart!)
      : undefined,
    helmValuesInput(repository, component),
  );
}
