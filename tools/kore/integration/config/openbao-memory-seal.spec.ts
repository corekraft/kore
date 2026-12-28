import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  componentValues,
  loadRepository,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import { renderChart, yamlDocuments } from "../../src/testing/index.js";

const memoryPath = "/run/kore/openbao";
const commonValues = "infra/environments/common/values/openbao.yaml";
const authDelegator =
  "infra/environments/common/values/openbao-auth-delegator.yaml";
const memorySeal = "infra/environments/common/values/openbao-memory-seal.yaml";
const keyId = "kore-memory-static-seal-1";

const flagOverlays = ["local", "vps", "managed-example", "nonprod", "prod"];

const nonprodServerConfig =
  "infra/environments/nonprod/values/openbao-server-config.yaml";

const seals = [
  {
    name: "nonprod",
    mirror: "infra/environments/nonprod/values/mirror/openbao.yaml",
  },
  {
    name: "prod",
    mirror: "infra/environments/prod/values/mirror/openbao.yaml",
  },
];

const keyLike = /[A-Za-z0-9+/]{43}=/;

function withOpenbao(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, openbao: on },
    },
  };
}

function openbaoComponent(repository: Repository): Component {
  const component = repository.catalog.components.find(
    ({ name }) => name === "openbao",
  );
  assert.ok(component, "openbao is a catalog component");
  return component;
}

function openbaoStatefulSet(rendered: string): string {
  const found = rendered
    .split(/^---$/m)
    .find(
      (document) =>
        /^kind: StatefulSet$/m.test(document) &&
        /^ {2}name: openbao$/m.test(document),
    );
  assert.ok(found, "the render has a StatefulSet named openbao");
  return found;
}

test("the openbao flag is off in every overlay", async () => {
  for (const name of flagOverlays) {
    const repository = await loadRepository(name);
    assert.equal(repository.environment.features?.openbao, false, name);
  }
});

for (const seal of seals) {
  test(`${seal.name}: with the openbao flag off, Helm gets the same OpenBao values as before, with no memory-only seal file`, async () => {
    const repository = await loadRepository(seal.name);
    assert.deepEqual(
      componentValues(
        withOpenbao(repository, false),
        openbaoComponent(repository),
      ),
      [commonValues, seal.mirror],
    );
  });

  test(`${seal.name}: the memory-only seal file names a memory-only path and no static seal key file under /etc`, async () => {
    const repository = await loadRepository(seal.name);
    const text = await readFile(join(repository.root, memorySeal), "utf8");
    assert.match(text, new RegExp(`path": "${memoryPath}"`));
    assert.doesNotMatch(text, /\/etc\/kore\/openbao/);
    assert.doesNotMatch(text, /place-seal-key/);
    assert.doesNotMatch(text, keyLike);
  });

  test(`${seal.name}: with the openbao flag off, the OpenBao render has no memory-only seal path`, async () => {
    const repository = await loadRepository(seal.name);
    const rendered = await renderChart(
      withOpenbao(repository, false),
      openbaoComponent(repository),
    );
    assert.equal(rendered.includes(memoryPath), false);
    assert.equal(rendered.includes("file:///openbao/seal/"), false);
  });

  test(`${seal.name}: the openbao readiness is its StatefulSet, named in the catalog`, async () => {
    const repository = await loadRepository(seal.name);
    assert.deepEqual(openbaoComponent(repository).readiness, [
      "statefulset/openbao",
    ]);
  });
}

for (const seal of seals.filter(({ name }) => name === "nonprod")) {
  test(`${seal.name}: the memory-only seal file reaches Helm after the mirror file only while the openbao flag is on`, async () => {
    const repository = await loadRepository(seal.name);
    assert.deepEqual(
      componentValues(
        withOpenbao(repository, true),
        openbaoComponent(repository),
      ),
      [
        commonValues,
        authDelegator,
        seal.mirror,
        memorySeal,
        nonprodServerConfig,
      ],
    );
  });

  test(`${seal.name}: with the openbao flag on, the render's OpenBao StatefulSet seals from the memory-only file, with no init container copying a key`, async () => {
    const repository = await loadRepository(seal.name);
    const rendered = await renderChart(
      withOpenbao(repository, true),
      openbaoComponent(repository),
    );
    const statefulSet = openbaoStatefulSet(rendered);
    assert.match(
      rendered,
      new RegExp(
        `current_key_id = "${keyId}"\\n\\s*current_key = "file:\\/\\/\\/openbao\\/seal\\/static-seal\\.key"`,
      ),
    );
    assert.match(statefulSet, /^\s+path: \/run\/kore\/openbao$/m);
    assert.match(statefulSet, /^\s+type: Directory$/m);
    assert.match(statefulSet, /mountPath: \/openbao\/seal/);
    assert.doesNotMatch(statefulSet, /initContainers:/);
  });

  test(`${seal.name}: with the openbao flag on, no object of the render holds a key value`, async () => {
    const repository = await loadRepository(seal.name);
    const rendered = await renderChart(
      withOpenbao(repository, true),
      openbaoComponent(repository),
    );
    assert.doesNotMatch(rendered, keyLike);
    assert.equal(rendered.includes("/etc/kore/openbao"), false);
  });
}

test("nonprod: the server config layer names cluster_name kore-nonprod and keeps the memory-only static seal", async () => {
  const repository = await loadRepository("nonprod");
  const [parsed] = await yamlDocuments(
    await readFile(join(repository.root, nonprodServerConfig), "utf8"),
  );
  const config = (parsed as { server: { ha: { raft: { config: string } } } })
    .server.ha.raft.config;
  assert.match(config, /^cluster_name = "kore-nonprod"$/m);
  assert.match(config, /^seal "static" \{$/m);
  assert.match(
    config,
    /current_key = "file:\/\/\/openbao\/seal\/static-seal\.key"/,
  );
  assert.doesNotMatch(config, keyLike);
});

test("nonprod: the server config writes its audit log through an audit block, and no initialize block, which OpenBao 2.7.3 refuses", async () => {
  const repository = await loadRepository("nonprod");
  const [parsed] = await yamlDocuments(
    await readFile(join(repository.root, nonprodServerConfig), "utf8"),
  );
  const config = (parsed as { server: { ha: { raft: { config: string } } } })
    .server.ha.raft.config;
  assert.match(config, /^audit "file" "file" \{$/m);
  assert.match(config, /file_path = "\/openbao\/audit\/audit\.log"/);
  assert.doesNotMatch(config, /initialize "audit"/);
});

test("nonprod: the render with the openbao flag on carries cluster_name kore-nonprod in the OpenBao config", async () => {
  const repository = await loadRepository("nonprod");
  const rendered = await renderChart(
    withOpenbao(repository, true),
    openbaoComponent(repository),
  );
  assert.match(rendered, /cluster_name = "kore-nonprod"/);
});

