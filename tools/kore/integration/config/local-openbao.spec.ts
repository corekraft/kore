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

const commonValues = "infra/environments/common/values/openbao.yaml";
const authDelegator =
  "infra/environments/common/values/openbao-auth-delegator.yaml";
const memorySeal = "infra/environments/common/values/openbao-memory-seal.yaml";
const localServerConfig =
  "infra/environments/local/values/openbao-server-config.yaml";
const localOperatorLogin =
  "infra/environments/local/values/openbao-operator-login.yaml";
const memoryPath = "/run/kore/openbao";
const keyId = "kore-memory-static-seal-1";
const keyLike = /[A-Za-z0-9+/]{43}=/;

type Features = Record<string, boolean>;

function withFeatures(repository: Repository, features: Features): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, ...features },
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

async function raftConfig(path: string): Promise<string> {
  const repository = await loadRepository("local");
  const [parsed] = await yamlDocuments(
    await readFile(join(repository.root, path), "utf8"),
  );
  return (parsed as { server: { ha: { raft: { config: string } } } }).server.ha
    .raft.config;
}

function withoutBootstrapBlocks(config: string): string {
  return config
    .replace(/\ninitialize "bootstrap-[^"]+" \{[\s\S]*?\n\}\n/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

test("local: the openbao, openbao-operator-login and secrets-api flags are declared off", async () => {
  const repository = await loadRepository("local");
  assert.equal(repository.environment.features?.openbao, false);
  assert.equal(repository.environment.features?.["openbao-operator-login"], false);
  assert.equal(repository.environment.features?.["secrets-api"], false);
});

test("local: with the openbao flag off, Helm gets only the common OpenBao values", async () => {
  const repository = await loadRepository("local");
  assert.deepEqual(
    componentValues(
      withFeatures(repository, { openbao: false }),
      openbaoComponent(repository),
    ),
    [commonValues],
  );
});

test("local: with the openbao flag on, Helm gets the common memory seal and the local server config, in that order", async () => {
  const repository = await loadRepository("local");
  assert.deepEqual(
    componentValues(
      withFeatures(repository, {
        openbao: true,
        "openbao-operator-login": false,
      }),
      openbaoComponent(repository),
    ),
    [commonValues, authDelegator, memorySeal, localServerConfig],
  );
});

test("local: the operator login reaches Helm after the server config only while openbao-operator-login is on", async () => {
  const repository = await loadRepository("local");
  assert.deepEqual(
    componentValues(
      withFeatures(repository, {
        openbao: true,
        "openbao-operator-login": true,
      }),
      openbaoComponent(repository),
    ),
    [commonValues, authDelegator, memorySeal, localServerConfig, localOperatorLogin],
  );
});

test("local: with both flags on, the OpenBao StatefulSet seals from the memory-only path, with no Secret volume and no init container", async () => {
  const repository = await loadRepository("local");
  const rendered = await renderChart(
    withFeatures(repository, {
      openbao: true,
      "openbao-operator-login": true,
    }),
    openbaoComponent(repository),
  );
  const statefulSet = openbaoStatefulSet(rendered);
  assert.match(statefulSet, new RegExp(`^\\s+path: ${memoryPath}$`, "m"));
  assert.match(statefulSet, /mountPath: \/openbao\/seal/);
  assert.doesNotMatch(statefulSet, /secretName/);
  assert.doesNotMatch(statefulSet, /initContainers:/);
  assert.match(
    rendered,
    new RegExp(
      `current_key_id = "${keyId}"\\n\\s*current_key = "file:\\/\\/\\/openbao\\/seal\\/static-seal\\.key"`,
    ),
  );
});

test("local: no OpenBao layer holds a Secret reference or a key value", async () => {
  const repository = await loadRepository("local");
  for (const path of [memorySeal, localServerConfig, localOperatorLogin]) {
    const text = await readFile(join(repository.root, path), "utf8");
    assert.doesNotMatch(text, /secretName|secretKeyRef|"secret"/, path);
    assert.doesNotMatch(text, keyLike, path);
  }
});

test("local: the server config names cluster kore-local, the seal key id and an audit file device with no description", async () => {
  const config = await raftConfig(localServerConfig);
  assert.match(config, /^cluster_name = "kore-local"$/m);
  assert.match(config, new RegExp(`current_key_id = "${keyId}"`));
  assert.match(config, /^audit "file" "file" \{$/m);
  assert.match(config, /file_path = "\/openbao\/audit\/audit\.log"/);
  assert.doesNotMatch(config, /description/);
  assert.doesNotMatch(config, /"to-file"/);
  assert.doesNotMatch(config, /initialize "/);
  assert.doesNotMatch(config, keyLike);
});

test("local: the operator login names cluster kore-local and the same audit device, with no description", async () => {
  const config = await raftConfig(localOperatorLogin);
  assert.match(config, /^cluster_name = "kore-local"$/m);
  assert.match(config, /^audit "file" "file" \{$/m);
  assert.doesNotMatch(config, /description/);
  assert.doesNotMatch(config, /"to-file"/);
  assert.doesNotMatch(config, /cluster_name = "kore-nonprod"/);
});

test("local: the operator login differs from the local server config by its bootstrap blocks only", async () => {
  assert.equal(
    withoutBootstrapBlocks(await raftConfig(localOperatorLogin)),
    withoutBootstrapBlocks(await raftConfig(localServerConfig)),
  );
});

test("local: the render with the OpenBao flags on carries cluster_name kore-local in the OpenBao config", async () => {
  const repository = await loadRepository("local");
  const rendered = await renderChart(
    withFeatures(repository, {
      openbao: true,
      "openbao-operator-login": true,
    }),
    openbaoComponent(repository),
  );
  assert.match(rendered, /cluster_name = "kore-local"/);
  assert.doesNotMatch(rendered, /cluster_name = "kore-nonprod"/);
  assert.doesNotMatch(rendered, keyLike);
});
