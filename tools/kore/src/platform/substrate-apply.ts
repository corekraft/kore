import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { ClusterReads } from "./substrate-cluster.js";
import {
  envOption,
  helmEnv,
  helmUpgradeArgs,
  withAbsoluteChart,
} from "./helm.js";
import {
  sandboxApiValuesFile,
  serviceRelease,
  substrateRelease,
  waitForServiceRollout,
} from "./substrate-settings.js";
import {
  substrateSetupOwner,
  type SubstrateSettings,
} from "./substrate-start.js";

export interface SubstrateFiles {
  read(path: string): string | undefined;
  write(path: string, text: string): void;
}

export const realFiles: SubstrateFiles = {
  read: (path) => (existsSync(path) ? readFileSync(path, "utf8") : undefined),
  write: (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
};

export interface SubstrateApply {
  repository: Repository;
  runner: Runner;
  reads: ClusterReads;
  files: SubstrateFiles;
  serviceNamespace: string;
  setupImage: () => string;
}

export function catalogComponent(
  repository: Repository,
  name: string,
): Component {
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === name,
  );
  if (component === undefined) {
    throw new Error(
      `The component ${name} is not in infra/catalog/components.yaml. The start installs and reads it from there, so add it before the start runs.`,
    );
  }
  return component;
}

export function substrateReleaseValuesFile(
  settings: SubstrateSettings,
  setupImage: () => string,
): string {
  const values: Record<string, unknown> = {
    store: { substrateWrites: settings.storeWrites },
    apiServer: { bootstrapOwners: [...settings.bootstrapOwners] },
  };
  if (settings.bootstrapOwners.includes(substrateSetupOwner)) {
    values.setup = { image: setupImage() };
  }
  return JSON.stringify(values);
}

export async function applySubstrateSettings(
  apply: SubstrateApply,
  settings: SubstrateSettings,
): Promise<void> {
  const substrate = catalogComponent(apply.repository, substrateRelease);
  const service = catalogComponent(apply.repository, serviceRelease);
  const releaseFile = join(
    apply.repository.root,
    ".kore",
    "tmp",
    "substrate-release.json",
  );
  apply.files.write(
    releaseFile,
    substrateReleaseValuesFile(settings, apply.setupImage),
  );
  await helmUpgrade(apply, substrate, releaseFile);
  const flagFile = join(
    apply.repository.root,
    ".kore",
    "tmp",
    "substrate-sandbox-api.json",
  );
  apply.files.write(flagFile, sandboxApiValuesFile(settings.sandboxApi));
  await helmUpgrade(apply, service, flagFile);
  await waitForServiceRollout(apply.reads, apply.serviceNamespace);
}

async function helmUpgrade(
  apply: SubstrateApply,
  component: Component,
  valuesFile: string,
): Promise<void> {
  const { repository } = apply;
  await apply.runner.run(
    "helm",
    withAbsoluteChart(repository, component, [
      ...helmUpgradeArgs(repository, component),
      "--values",
      valuesFile,
    ]),
    {
      capture: true,
      cwd: repository.root,
      ...envOption(helmEnv(repository, component)),
    },
  );
}
