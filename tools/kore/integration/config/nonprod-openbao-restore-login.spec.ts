import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  componentValues,
  featureEnabled,
  loadRepository,
  type Repository,
} from "../../src/config/index.js";

const flag = "openbao-restore-login";
const restoreLayer =
  "infra/environments/nonprod/values/openbao-restore-login.yaml";
const mount = "kore-backup-restore";
const roleName = "kore-backup-openbao-restore";
const serviceAccount = "kore-backup-openbao-restore";
const namespace = "kore-backup";
const sealMountPath = "/openbao/seal";
const sealHostPath = "/run/kore/openbao";

type Volume = { name: string; hostPath?: { path: string; type: string } };
type VolumeMount = { name: string; mountPath: string; readOnly?: boolean };
type RaftValues = {
  server: {
    ha: { raft: { config: string } };
    volumes?: Volume[];
    volumeMounts?: VolumeMount[];
  };
};

async function readValues(
  repository: Repository,
  path: string,
): Promise<RaftValues> {
  const text = await readFile(join(repository.root, path), "utf8");
  return JSON.parse(text) as RaftValues;
}

async function readConfig(
  repository: Repository,
  path: string,
): Promise<string> {
  return (await readValues(repository, path)).server.ha.raft.config;
}

function policyPaths(config: string): string[] {
  return [...config.matchAll(/path \\"([^\\"]*)\\"/g)].map(
    (match) => match[1] ?? "",
  );
}

function openbaoLayers(repository: Repository): string[] {
  const component = repository.catalog.components.find(
    (entry) => entry.name === "openbao",
  );
  assert.ok(component, "openbao is a catalog component");
  return componentValues(repository, component);
}

function withFlag(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [flag]: on },
    },
  };
}

test("keeps the restore login out of the nonprod openbao render while its value is off", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(featureEnabled(repository.environment, flag), false);
  assert.equal(openbaoLayers(repository).includes(restoreLayer), false);
});

test("renders the restore login in the nonprod openbao render only while its value is on", async () => {
  const on = withFlag(await loadRepository("nonprod"), true);
  assert.ok(openbaoLayers(on).includes(restoreLayer));
});

test("declares the restore mount in the restore layer alone, and in no other values file", async () => {
  const repository = await loadRepository("nonprod");
  const files = await readdir(join(repository.root, "infra/environments"), {
    recursive: true,
  });
  const declaring = files
    .filter((file) => file.endsWith(".yaml"))
    .filter((file) => !file.endsWith("openbao-restore-login.yaml"));
  for (const file of declaring) {
    const text = await readFile(
      join(repository.root, "infra/environments", file),
      "utf8",
    );
    assert.doesNotMatch(
      text,
      new RegExp(mount),
      `infra/environments/${file} declares the ${mount} mount. Only ${restoreLayer} declares it.`,
    );
  }
});

test("keeps the restore value off in every environment overlay", async () => {
  const root = (await loadRepository("nonprod")).root;
  const names = (
    await readdir(join(root, "infra/environments"), { withFileTypes: true })
  )
    .filter((entry) => entry.isDirectory() && entry.name !== "common")
    .map((entry) => entry.name)
    .sort();
  assert.ok(
    names.includes("nonprod"),
    "infra/environments must hold the nonprod overlay",
  );
  for (const name of names) {
    const loaded = await loadRepository(name);
    assert.notEqual(
      featureEnabled(loaded.environment, flag),
      true,
      `${name} turns on ${flag}. The value stays off in every overlay until the owner turns it on for a rebuild.`,
    );
  }
});

test("the restore layer has its own mount, not kubernetes, and the restore role names that mount", async () => {
  const config = await readConfig(
    await loadRepository("nonprod"),
    restoreLayer,
  );
  assert.match(config, new RegExp(`path = "sys/auth/${mount}"`));
  assert.match(config, new RegExp(`path = "auth/${mount}/role/${roleName}"`));
  assert.doesNotMatch(config, /sys\/auth\/kubernetes/);
  assert.doesNotMatch(config, /auth\/kubernetes\//);
});

test("the restore role binds the one ServiceAccount in its namespace, with a 900-second token and no default policy", async () => {
  const config = await readConfig(
    await loadRepository("nonprod"),
    restoreLayer,
  );
  assert.match(
    config,
    new RegExp(`bound_service_account_names = \\["${serviceAccount}"\\]`),
  );
  assert.match(
    config,
    new RegExp(`bound_service_account_namespaces = \\["${namespace}"\\]`),
  );
  assert.match(config, /token_ttl = 900/);
  assert.match(config, /token_max_ttl = 900/);
  assert.match(config, /token_no_default_policy = true/);
});

test("the restore policy grants update on the snapshot restore path only, and never the force path", async () => {
  const config = await readConfig(
    await loadRepository("nonprod"),
    restoreLayer,
  );
  assert.deepEqual(policyPaths(config), ["sys/storage/raft/snapshot"]);
  assert.match(config, /capabilities = \[\\"update\\"\]/);
  assert.doesNotMatch(config, /snapshot-force/);
});

test("the restore layer declares no audit device in self-initialization and no token reviewer", async () => {
  const config = await readConfig(
    await loadRepository("nonprod"),
    restoreLayer,
  );
  assert.doesNotMatch(config, /initialize "audit"/);
  assert.doesNotMatch(config, /token_reviewer_jwt|disable_local_ca_jwt/);
});

test("mounts the static seal key read-only at the path the restore layer reads it, from the memory-only seal host path", async () => {
  const repository = await loadRepository("nonprod");
  const values = await readValues(repository, restoreLayer);
  assert.match(
    values.server.ha.raft.config,
    /file:\/\/\/openbao\/seal\/static-seal\.key/,
  );
  const mounts = (values.server.volumeMounts ?? []).filter(
    (volumeMount) => volumeMount.mountPath === sealMountPath,
  );
  assert.equal(
    mounts.length,
    1,
    `${restoreLayer} must mount the seal at ${sealMountPath} once under server.volumeMounts. The restore layer reads file:///openbao/seal/static-seal.key from it.`,
  );
  const [sealMount] = mounts;
  assert.equal(
    sealMount?.readOnly,
    true,
    `The ${sealMountPath} mount must be read-only.`,
  );
  const volume = (values.server.volumes ?? []).find(
    (candidate) => candidate.name === sealMount?.name,
  );
  assert.ok(
    volume,
    `No volume named ${sealMount?.name} in ${restoreLayer}. Add it under server.volumes, next to the ${sealMountPath} mount.`,
  );
  assert.deepEqual(volume.hostPath, { path: sealHostPath, type: "Directory" });
});
