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
import { renderChart } from "../../src/testing/index.js";

const memoryPath = "/run/kore/openbao";
const commonValues = "infra/environments/common/values/openbao.yaml";

const flagOverlays = ["local", "vps", "managed-example", "nonprod", "prod"];

const seals = [
  {
    name: "nonprod",
    keyId: "kore-nonprod-static-seal-1",
    values: "infra/environments/nonprod/values/openbao.yaml",
    mirror: "infra/environments/nonprod/values/mirror/openbao.yaml",
  },
  {
    name: "prod",
    keyId: "kore-prod-static-seal-1",
    values: "infra/environments/prod/values/openbao.yaml",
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

  test(`${seal.name}: the memory-only seal file reaches Helm after the mirror file only while the openbao flag is on`, async () => {
    const repository = await loadRepository(seal.name);
    assert.deepEqual(
      componentValues(
        withOpenbao(repository, true),
        openbaoComponent(repository),
      ),
      [commonValues, seal.mirror, seal.values],
    );
  });

  test(`${seal.name}: the seal file names a memory-only path and no static seal key file under /etc`, async () => {
    const repository = await loadRepository(seal.name);
    const text = await readFile(join(repository.root, seal.values), "utf8");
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
        `current_key_id = "${seal.keyId}"\\n\\s*current_key = "file:\\/\\/\\/openbao\\/seal\\/static-seal\\.key"`,
      ),
    );
    assert.match(statefulSet, /^ {10}path: \/run\/kore\/openbao$/m);
    assert.match(statefulSet, /^ {14}type: Directory$/m);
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

  test(`${seal.name}: the openbao readiness is its StatefulSet, named in the catalog`, async () => {
    const repository = await loadRepository(seal.name);
    assert.deepEqual(openbaoComponent(repository).readiness, [
      "statefulset/openbao",
    ]);
  });
}
