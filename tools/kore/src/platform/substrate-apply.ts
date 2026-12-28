import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { ClusterReads } from "./substrate-cluster.js";
import { upgradeWithValues } from "./substrate-helm.js";
import {
  sandboxApiValuesFile,
  serviceRelease,
  substrateRelease,
  waitForServiceRollout,
} from "./substrate-settings.js";
import {
  substrateClosedOwner,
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
  configured: SubstrateSettings;
  watch: <T>(
    component: Component,
    run: (guarded: Runner) => Promise<T>,
  ) => Promise<T>;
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
): string {
  return JSON.stringify({
    store: { substrateWrites: settings.storeWrites },
    apiServer: { bootstrapOwners: [...settings.bootstrapOwners] },
  });
}

function substrateValuesAreConfigured(settings: SubstrateSettings): boolean {
  return (
    !settings.storeWrites &&
    settings.bootstrapOwners.length === 1 &&
    settings.bootstrapOwners[0] === substrateClosedOwner
  );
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
  const releaseText = substrateReleaseValuesFile(settings);
  apply.files.write(releaseFile, releaseText);
  const watch = settings.storeWrites ? apply.watch : undefined;
  await upgradeWithValues(
    apply.repository,
    apply.runner,
    substrate,
    {
      path: releaseFile,
      text: releaseText,
      current: substrateValuesAreConfigured(settings),
    },
    watch,
  );
  const flagFile = join(
    apply.repository.root,
    ".kore",
    "tmp",
    "substrate-sandbox-api.json",
  );
  const flagText = sandboxApiValuesFile(settings.sandboxApi);
  apply.files.write(flagFile, flagText);
  await upgradeWithValues(
    apply.repository,
    apply.runner,
    service,
    {
      path: flagFile,
      text: flagText,
      current: !settings.sandboxApi || apply.configured.sandboxApi,
    },
    watch,
  );
  const rollout = (guarded: Runner) =>
    waitForServiceRollout(
      { ...apply.reads, runner: guarded },
      apply.serviceNamespace,
    );
  if (watch === undefined) {
    await rollout(apply.runner);
    return;
  }
  await watch({ ...service, namespace: apply.serviceNamespace }, rollout);
}
