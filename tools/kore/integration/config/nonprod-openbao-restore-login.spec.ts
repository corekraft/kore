import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { featureEnabled, loadRepository } from "../../src/config/index.js";
import {
  allNamedDifferences,
  assertNamedDifferences,
  flag,
  memorySealDifferences,
  memorySealLayer,
  mount,
  namespace,
  openbaoLayers,
  policyPaths,
  readConfig,
  readValues,
  restoreDifferences,
  restoreLayer,
  roleName,
  sealHostPath,
  sealMountPath,
  sections,
  serviceAccount,
  withFlag,
  type Section,
} from "./nonprod-openbao-restore-login-support.js";

test("keeps the restore login out of the nonprod openbao render while its value is off", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(
    featureEnabled(repository.environment, flag),
    false,
    `infra/environments/nonprod/environment.yaml turns on ${flag}. Set it to false. It goes on only for a rebuild, before a fresh OpenBao first starts.`,
  );
  assert.equal(
    openbaoLayers(repository).includes(restoreLayer),
    false,
    `The nonprod openbao render holds ${restoreLayer} while ${flag} is off. In infra/catalog/components.yaml, bind that layer to ${flag}.`,
  );
});

test("renders the restore login in the nonprod openbao render only while its value is on", async () => {
  const on = withFlag(await loadRepository("nonprod"), true);
  assert.ok(
    openbaoLayers(on).includes(restoreLayer),
    `The nonprod openbao render does not hold ${restoreLayer} while ${flag} is on. In infra/catalog/components.yaml, bind that layer to ${flag}.`,
  );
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
  const tofuFiles = await readdir(join(repository.root, "infra/tofu"), {
    recursive: true,
    withFileTypes: true,
  });
  for (const entry of tofuFiles) {
    if (!entry.isFile()) {
      continue;
    }
    const file = join(entry.parentPath, entry.name);
    const label = relative(repository.root, file);
    const text = await readFile(file, "utf8");
    assert.doesNotMatch(
      text,
      new RegExp(mount),
      `${label} declares ${mount}. Self-initialization is the only writer of ${mount}, ${roleName} and its policy.`,
    );
    assert.doesNotMatch(
      text,
      new RegExp(roleName),
      `${label} declares ${roleName}. Self-initialization is the only writer of ${mount}, ${roleName} and its policy.`,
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
  assert.match(
    config,
    new RegExp(`path = "sys/auth/${mount}"`),
    `${restoreLayer} must enable its own auth mount: path = "sys/auth/${mount}".`,
  );
  assert.match(
    config,
    new RegExp(`path = "auth/${mount}/role/${roleName}"`),
    `${restoreLayer} must write the role ${roleName} to its own mount: path = "auth/${mount}/role/${roleName}".`,
  );
  assert.doesNotMatch(
    config,
    /sys\/auth\/kubernetes/,
    `${restoreLayer} must not enable the mount kubernetes. Use the mount ${mount}.`,
  );
  assert.doesNotMatch(
    config,
    /auth\/kubernetes\//,
    `${restoreLayer} must not write to auth/kubernetes/. Write the role to auth/${mount}/.`,
  );
});

test("the restore role binds the one ServiceAccount in its namespace, with a 900-second token and no default policy", async () => {
  const config = await readConfig(
    await loadRepository("nonprod"),
    restoreLayer,
  );
  assert.match(
    config,
    new RegExp(`bound_service_account_names = \\["${serviceAccount}"\\]`),
    `In ${restoreLayer}, set bound_service_account_names of ${roleName} to ["${serviceAccount}"] and to nothing else.`,
  );
  assert.match(
    config,
    new RegExp(`bound_service_account_namespaces = \\["${namespace}"\\]`),
    `In ${restoreLayer}, set bound_service_account_namespaces of ${roleName} to ["${namespace}"] and to nothing else.`,
  );
  assert.match(
    config,
    /token_ttl = 900/,
    `In ${restoreLayer}, set token_ttl of ${roleName} to 900 seconds.`,
  );
  assert.match(
    config,
    /token_max_ttl = 900/,
    `In ${restoreLayer}, set token_max_ttl of ${roleName} to 900 seconds.`,
  );
  assert.match(
    config,
    /token_no_default_policy = true/,
    `In ${restoreLayer}, set token_no_default_policy of ${roleName} to true, so that the token holds the restore policy only.`,
  );
});

test("the restore role binds the namespace that the platform config names for the backup jobs", async () => {
  const repository = await loadRepository("nonprod");
  const path = "infra/charts/platform-config/values.yaml";
  const values = parse(
    await readFile(join(repository.root, path), "utf8"),
  ) as { backupJobs?: { namespace?: unknown } } | null;
  const backupNamespace = values?.backupJobs?.namespace;
  assert.equal(
    backupNamespace,
    namespace,
    `${path} must set backupJobs.namespace to ${namespace}. The restore role binds bound_service_account_namespaces to that value.`,
  );
});

test("the restore policy grants update on the snapshot restore path only, and never the force path", async () => {
  const config = await readConfig(
    await loadRepository("nonprod"),
    restoreLayer,
  );
  assert.deepEqual(
    policyPaths(config),
    ["sys/storage/raft/snapshot"],
    `The restore policy in ${restoreLayer} must name one path only: sys/storage/raft/snapshot. Remove each other path.`,
  );
  assert.match(
    config,
    /capabilities = \[\\"update\\"\]/,
    `The restore policy in ${restoreLayer} must grant update and nothing else: capabilities = ["update"].`,
  );
  assert.doesNotMatch(
    config,
    /snapshot-force/,
    `${restoreLayer} must not name snapshot-force. A forced restore restores a snapshot of another cluster. Use sys/storage/raft/snapshot.`,
  );
});

test("the restore layer declares no audit device in self-initialization and no token reviewer", async () => {
  const config = await readConfig(
    await loadRepository("nonprod"),
    restoreLayer,
  );
  assert.doesNotMatch(
    config,
    /initialize "audit"/,
    `${restoreLayer} declares an audit device in self-initialization. Remove the initialize "audit" stanza.`,
  );
  assert.doesNotMatch(
    config,
    /token_reviewer_jwt|disable_local_ca_jwt/,
    `${restoreLayer} sets token_reviewer_jwt or disable_local_ca_jwt. Remove it. OpenBao reviews tokens with its own ServiceAccount.`,
  );
});

test("mounts the static seal key read-only at the path the restore layer reads it, from the memory-only seal host path", async () => {
  const repository = await loadRepository("nonprod");
  const values = await readValues(repository, restoreLayer);
  assert.match(
    values.server.ha.raft.config,
    /file:\/\/\/openbao\/seal\/static-seal\.key/,
    `In ${restoreLayer}, the static seal must read file:///openbao/seal/static-seal.key.`,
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
    `In ${restoreLayer}, set readOnly: true on the ${sealMountPath} mount under server.volumeMounts.`,
  );
  const volume = (values.server.volumes ?? []).find(
    (candidate) => candidate.name === sealMount?.name,
  );
  assert.ok(
    volume,
    `No volume named ${sealMount?.name} in ${restoreLayer}. Add it under server.volumes, next to the ${sealMountPath} mount.`,
  );
  assert.deepEqual(
    volume.hostPath,
    { path: sealHostPath, type: "Directory" },
    `In ${restoreLayer}, the volume ${sealMount?.name} must be the hostPath ${sealHostPath} with type Directory. That path is in memory only, so the seal key does not reach the disk.`,
  );
});

test("keeps the restore layer seal parts equal to the memory seal layer and nothing else differs outside the named differences", async () => {
  const repository = await loadRepository("nonprod");
  const restore = await readValues(repository, restoreLayer);
  const memorySeal = await readValues(repository, memorySealLayer);
  const restoreSections = sections(restore.server.ha.raft.config);
  const memorySealSections = sections(memorySeal.server.ha.raft.config);
  const seal = (items: Section[], layer: string): string => {
    const found = items.find(({ header }) =>
      header.startsWith('seal "static"'),
    );
    assert.ok(
      found,
      `No seal "static" stanza in ${layer}. Add it, so that OpenBao reads the key from file:///openbao/seal/static-seal.key.`,
    );
    return found.text;
  };
  assert.equal(
    seal(restoreSections, restoreLayer),
    seal(memorySealSections, memorySealLayer),
    `The restore layer seal stanza must equal ${memorySealLayer}. The static seal reads the same memory-only key file on a rebuild.`,
  );
  assert.deepEqual(
    restore.server.volumes,
    memorySeal.server.volumes,
    `The restore layer volumes must equal ${memorySealLayer} volumes. Both read the memory-only seal key from ${sealHostPath}.`,
  );
  assert.deepEqual(
    restore.server.volumeMounts,
    memorySeal.server.volumeMounts,
    `The restore layer volume mounts must equal ${memorySealLayer} volume mounts. The restore container reads the seal key at ${sealMountPath}.`,
  );
  assertNamedDifferences(restoreSections, restoreDifferences, restoreLayer);
  assertNamedDifferences(
    memorySealSections,
    memorySealDifferences,
    memorySealLayer,
  );
  const namedHeaders = new Set(
    allNamedDifferences.map(({ header }) => header),
  );
  const described = allNamedDifferences
    .map(({ header, reason }) => `${header} (${reason})`)
    .join(" ");
  const remainder = (items: Section[]): string[] =>
    items
      .filter(({ header }) => !namedHeaders.has(header))
      .map(({ text }) => text);
  assert.deepEqual(
    remainder(restoreSections),
    remainder(memorySealSections),
    `The restore layer differs from ${memorySealLayer} outside the named differences. The named differences are: ${described}. Keep the restore layer in step with ${memorySealLayer}.`,
  );
});
