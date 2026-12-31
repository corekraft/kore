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

test("keeps the restore layer seal parts equal to the memory seal layer and nothing else differs outside the named differences", async () => {
  const repository = await loadRepository("nonprod");
  const restore = await readValues(repository, restoreLayer);
  const memorySeal = await readValues(repository, memorySealLayer);
  const restoreSections = sections(restore.server.ha.raft.config);
  const memorySealSections = sections(memorySeal.server.ha.raft.config);
  const seal = (items: Section[]): string => {
    const found = items.find(({ header }) =>
      header.startsWith('seal "static"'),
    );
    assert.ok(
      found,
      `No seal "static" stanza. Add seal "static" so OpenBao reads its static seal key from file:///openbao/seal/static-seal.key.`,
    );
    return found.text;
  };
  assert.equal(
    seal(restoreSections),
    seal(memorySealSections),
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
