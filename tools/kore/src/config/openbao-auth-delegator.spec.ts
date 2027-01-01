import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { parse } from "yaml";
import {
  componentValues,
  enabledComponents,
  featureEnabled,
  loadRepository,
  type Component,
  type Repository,
} from "./index.js";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const commonValues = "infra/environments/common/values/openbao.yaml";
const authDelegatorValues =
  "infra/environments/common/values/openbao-auth-delegator.yaml";

type Values = { server?: { authDelegator?: { enabled?: unknown } } };

async function authDelegatorSetting(path: string): Promise<unknown> {
  const values = parse(
    await readFile(`${repositoryRoot}${path}`, "utf8"),
  ) as Values;
  return values.server?.authDelegator?.enabled;
}

function openbaoComponent(repository: Repository): Component {
  const component = repository.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  assert.ok(component, "openbao is a catalog component");
  return component;
}

function withOpenbao(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, openbao: on },
    },
  };
}

async function environmentNames(): Promise<string[]> {
  const names = (
    await readdir(`${repositoryRoot}infra/environments`, {
      withFileTypes: true,
    })
  )
    .filter((entry) => entry.isDirectory() && entry.name !== "common")
    .map((entry) => entry.name)
    .sort();
  assert.ok(
    names.includes("vps") && names.includes("local"),
    "the environments folder must hold the overlays",
  );
  return names;
}

let sharedEnvironmentNames: Promise<string[]> | undefined;
const sharedRepositories = new Map<string, Promise<Repository>>();

function environmentNamesOnce(): Promise<string[]> {
  sharedEnvironmentNames ??= environmentNames();
  return sharedEnvironmentNames;
}

function loadEnvironmentOnce(name: string): Promise<Repository> {
  let repository = sharedRepositories.get(name);
  if (repository === undefined) {
    repository = loadRepository(name);
    sharedRepositories.set(name, repository);
  }
  return repository;
}

test("the common OpenBao values keep the chart's auth delegator off, so the common layer alone renders no system:auth-delegator binding", async () => {
  assert.equal(
    await authDelegatorSetting(commonValues),
    false,
    "the common OpenBao values must keep server.authDelegator.enabled false",
  );
});

test("a separate values file turns the chart's auth delegator on, which binds each OpenBao pod's own ServiceAccount to system:auth-delegator", async () => {
  assert.equal(
    await authDelegatorSetting(authDelegatorValues),
    true,
    `${authDelegatorValues} must set server.authDelegator.enabled true, so OpenBao reviews login tokens with its own ServiceAccount`,
  );
});

test("with the openbao flag off, no layer that the render or the delivery reads for the openbao component turns the auth delegator on, in any environment", async () => {
  for (const name of await environmentNamesOnce()) {
    const repository = withOpenbao(await loadEnvironmentOnce(name), false);
    const layers = componentValues(repository, openbaoComponent(repository));
    assert.ok(
      layers.includes(commonValues),
      `${name} must read the common OpenBao values`,
    );
    for (const layer of layers) {
      assert.notEqual(
        await authDelegatorSetting(layer),
        true,
        `${layer} turns the auth delegator on in ${name} while the openbao flag is off, so the chart renders a system:auth-delegator binding there. Move the setting into ${authDelegatorValues}, which only the openbao flag applies`,
      );
    }
  }
});

test("with the openbao flag on, the auth delegator layer is read after the common OpenBao values, so it is the setting Helm keeps", async () => {
  const repository = withOpenbao(await loadEnvironmentOnce("vps"), true);
  const layers = componentValues(repository, openbaoComponent(repository));
  assert.ok(
    layers.includes(authDelegatorValues),
    `${authDelegatorValues} must be read while the openbao flag is on`,
  );
  assert.ok(
    layers.indexOf(authDelegatorValues) > layers.indexOf(commonValues),
    `${authDelegatorValues} must come after ${commonValues}, so its setting wins`,
  );
});

test("no environment enables the openbao component, so no cluster binding renders in any environment today", async () => {
  for (const name of await environmentNamesOnce()) {
    const repository = await loadEnvironmentOnce(name);
    assert.equal(
      featureEnabled(repository.environment, "openbao"),
      false,
      `${name} must keep the flag openbao off, so the chart value renders nothing`,
    );
    assert.equal(
      enabledComponents(repository).some((c) => c.name === "openbao"),
      false,
      `${name} must not render the openbao component, so no system:auth-delegator binding renders`,
    );
  }
});
