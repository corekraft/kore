import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { parse } from "yaml";
import {
  appliedFlags,
  componentValues,
  enabledComponents,
  loadRepository,
  orderedComponents,
  type Component,
  type Repository,
} from "./index.js";
import { withOpenbaoListenerAfterConfig } from "./openbao-listener-after-config.js";
import { overlayErrors } from "./overlay-errors.js";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const flag = "openbao-listener-tls";
const certificateComponent = "kore-openbao-listener-certificate";

type Named = { name: string } & Record<string, unknown>;

type Values = {
  global?: { tlsDisable?: boolean };
  server: {
    ha: { raft: { config: string } };
    extraEnvironmentVars?: Record<string, string>;
    volumes: Named[];
    volumeMounts: Named[];
  };
};

type Dict = Record<string, unknown>;

const isMap = (value: unknown): value is Dict =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function merge(base: Dict, layer: Dict): Dict {
  const out: Dict = { ...base };
  for (const [key, value] of Object.entries(layer)) {
    const prior = out[key];
    out[key] = isMap(prior) && isMap(value) ? merge(prior, value) : value;
  }
  return out;
}

function openbaoComponent(repository: Repository): Component {
  const component = repository.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  assert.ok(component, "openbao is a catalog component");
  return component;
}

function withFlag(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        ...repository.environment.features,
        openbao: on,
        [flag]: on,
      },
    },
  };
}

async function renderedOpenbaoValues(repository: Repository): Promise<Values> {
  let values: Dict = {};
  for (const path of componentValues(
    repository,
    openbaoComponent(repository),
  )) {
    values = merge(
      values,
      parse(await readFile(`${repositoryRoot}${path}`, "utf8")) as Dict,
    );
  }
  return values as Values;
}

function listenerBlock(config: string): string {
  const block = /listener "tcp" \{[^}]*\}/.exec(config)?.[0];
  assert.ok(block, "the raft config holds one tcp listener");
  return block;
}

test("with the listener flag off, openbao keeps the catalog unchanged", async () => {
  const loaded = await loadRepository("vps");
  const repository = {
    ...loaded,
    environment: {
      ...loaded.environment,
      features: {
        ...loaded.environment.features,
        openbao: true,
        [flag]: false,
      },
    },
  };
  const catalog = withOpenbaoListenerAfterConfig(
    repository.catalog,
    repository.environment,
  );
  assert.equal(catalog, repository.catalog);
  assert.deepEqual(await overlayErrors(repository), []);
  assert.deepEqual(
    orderedComponents(catalog).map(({ name }) => name),
    orderedComponents(repository.catalog).map(({ name }) => name),
  );
});

test("with the listener flag on, the listener certificate comes before openbao", async () => {
  const loaded = await loadRepository("vps");
  const repository = {
    ...loaded,
    environment: {
      ...loaded.environment,
      features: {
        ...loaded.environment.features,
        openbao: true,
        [flag]: true,
      },
    },
  };
  const catalog = withOpenbaoListenerAfterConfig(
    repository.catalog,
    repository.environment,
  );
  const order = orderedComponents(catalog).map(({ name }) => name);
  assert.ok(
    order.indexOf(certificateComponent) < order.indexOf("openbao"),
    `${certificateComponent} comes before openbao`,
  );
  const errors = await overlayErrors({ ...repository, catalog });
  assert.equal(
    errors.some((error) => error.includes("depends on")),
    false,
    `no gated dependency error: ${errors.join("; ")}`,
  );
});

test("with the listener flag off, the openbao listener keeps tls_disable, and no certificate, secret mount or CA path reaches the pod", async () => {
  const repository = withFlag(await loadRepository("vps"), false);
  const values = await renderedOpenbaoValues(repository);
  const listener = listenerBlock(values.server.ha.raft.config);
  assert.match(listener, /tls_disable = 1/);
  assert.doesNotMatch(listener, /tls_cert_file|tls_key_file/);
  assert.equal(values.server.extraEnvironmentVars, undefined);
  assert.equal(
    values.server.volumes.some(
      (volume) => volume.name === "openbao-listener-tls",
    ),
    false,
  );
  assert.equal(
    enabledComponents(repository).some((c) => c.name === certificateComponent),
    false,
  );
});

test("with the listener flag on, the openbao values set tlsDisable false and BAO_CACERT, name tls_cert_file and tls_key_file with no tls_disable, and mount the listener secret", async () => {
  const repository = withFlag(await loadRepository("vps"), true);
  const values = await renderedOpenbaoValues(repository);
  const config: string = values.server.ha.raft.config;
  const listener = listenerBlock(config);
  assert.doesNotMatch(listener, /tls_disable/);
  assert.match(listener, /tls_cert_file = "\/openbao\/tls\/tls\.crt"/);
  assert.match(listener, /tls_key_file = "\/openbao\/tls\/tls\.key"/);
  assert.equal(values.global?.tlsDisable, false);
  assert.equal(
    values.server.extraEnvironmentVars?.BAO_CACERT,
    "/openbao/tls/ca.crt",
  );
  assert.deepEqual(
    values.server.volumes.find(
      (volume) => volume.name === "openbao-listener-tls",
    ),
    {
      name: "openbao-listener-tls",
      secret: { secretName: "openbao-listener-tls" },
    },
  );
  assert.deepEqual(
    values.server.volumeMounts.find(
      (mount) => mount.name === "openbao-listener-tls",
    ),
    { name: "openbao-listener-tls", mountPath: "/openbao/tls", readOnly: true },
  );
});

test("the listener certificate template lists 127.0.0.1 as an IP address", async () => {
  const template = await readFile(
    `${repositoryRoot}infra/charts/openbao-listener-certificate/templates/certificate.yaml`,
    "utf8",
  );
  assert.match(template, /ipAddresses:\s*\n\s+- 127\.0\.0\.1\n/);
});

test("the listener flag lists nonprod and prod as not applicable, and is not applied there", async () => {
  const repository = await loadRepository("vps");
  const entry = repository.flags.flags.find((e) => e.name === flag);
  assert.ok(entry, `${flag} is declared in infra/catalog/flags.yaml`);
  for (const environment of ["nonprod", "prod"]) {
    assert.ok(
      entry.notApplicable?.includes(environment),
      `${flag} is marked not applicable to ${environment}`,
    );
    assert.equal(
      appliedFlags(repository.flags, environment).includes(flag),
      false,
      `${flag} is not applied in ${environment}`,
    );
  }
});

test("with the listener flag on, the TLS listener keeps the static seal and the audit request of the plain listener", async () => {
  const off = await renderedOpenbaoValues(
    withFlag(await loadRepository("vps"), false),
  );
  const on = await renderedOpenbaoValues(
    withFlag(await loadRepository("vps"), true),
  );
  const outside = (config: string) => config.replace(listenerBlock(config), "");
  assert.equal(
    outside(on.server.ha.raft.config),
    outside(off.server.ha.raft.config),
  );
});

test("with the listener flag on, the certificate component is enabled in the openbao namespace with the cert-manager and kore-local-tls dependencies, and openbao depends on it", async () => {
  const repository = withFlag(await loadRepository("vps"), true);
  const component = enabledComponents(repository).find(
    (c) => c.name === certificateComponent,
  );
  assert.ok(component, "the certificate component is enabled");
  assert.equal(component.namespace, "openbao");
  assert.equal(component.featureFlag, flag);
  assert.deepEqual(component.dependencies, ["cert-manager", "kore-local-tls"]);
  const catalog = withOpenbaoListenerAfterConfig(
    repository.catalog,
    repository.environment,
  );
  const openbao = catalog.components.find(({ name }) => name === "openbao");
  assert.ok(openbao, "openbao is a catalog component");
  assert.ok(
    openbao.dependencies.includes(certificateComponent),
    `openbao lists ${certificateComponent} in its dependencies`,
  );
});

test("the listener flag is declared in the manifest as a feature, requires openbao, and is not on in any environment", async () => {
  const repository = await loadRepository("vps");
  const entry = repository.flags.flags.find((e) => e.name === flag);
  assert.ok(entry, `${flag} is declared in infra/catalog/flags.yaml`);
  assert.equal(entry.kind, "feature");
  assert.deepEqual(entry.requires, ["openbao"]);
  const names = (
    await readdir(`${repositoryRoot}infra/environments`, {
      withFileTypes: true,
    })
  )
    .filter((item) => item.isDirectory() && item.name !== "common")
    .map((item) => item.name);
  assert.ok(names.includes("vps") && names.includes("local"));
  for (const name of names) {
    const loaded = await loadRepository(name);
    assert.notEqual(
      loaded.environment.features?.[flag],
      true,
      `${name} must not turn ${flag} on`,
    );
  }
});
