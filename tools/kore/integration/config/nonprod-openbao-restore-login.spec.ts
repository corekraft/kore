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
const memorySealLayer =
  "infra/environments/common/values/openbao-memory-seal.yaml";
const mount = "kore-backup-restore";
const roleName = "kore-backup-openbao-restore";
const serviceAccount = "kore-backup-openbao-restore";
const namespace = "kore-backup";
const sealMountPath = "/openbao/seal";
const sealHostPath = "/run/kore/openbao";

type Volume = { name: string; hostPath?: { path: string; type: string } };
type VolumeMount = { name: string; mountPath: string; readOnly?: boolean };
type Section = { header: string; text: string };

const restoreDifferences: Record<string, string> = {
  'initialize "restore-auth"':
    "Self-initialization enables the restore login's own Kubernetes auth mount before OpenTofu can log in on a rebuild.",
  'initialize "restore-config"':
    "Self-initialization points the restore login at the Kubernetes API before OpenTofu can log in on a rebuild.",
  'initialize "restore-policy"':
    "Self-initialization writes the snapshot-only policy that limits the restore login to a restore.",
  'initialize "restore-role"':
    "Self-initialization writes the restore role that binds the restore ServiceAccount before OpenTofu runs.",
};
const auditReason =
  "The audit block writes the audit log; OpenBao 2.7.3 refuses the audit request in self-initialization.";

function differenceReason(header: string): string | undefined {
  if (header in restoreDifferences) return restoreDifferences[header];
  if (header.startsWith("audit ") || header === 'initialize "audit"') {
    return auditReason;
  }
  return undefined;
}

function sections(config: string): Section[] {
  const result: Section[] = [];
  let current: string[] = [];
  let depth = 0;
  for (const line of config.split("\n")) {
    if (line.trim() === "" && current.length === 0) continue;
    current.push(line);
    for (const character of line) {
      if (character === "{") depth += 1;
      if (character === "}") depth -= 1;
    }
    if (depth === 0 && line.trim() !== "") {
      const text = current.join("\n").trim();
      current = [];
      if (text !== "") {
        result.push({
          header: (text.split("\n")[0] ?? "").replace(/ \{$/, ""),
          text,
        });
      }
    }
  }
  if (current.length > 0) {
    const text = current.join("\n").trim();
    if (text !== "") {
      result.push({
        header: (text.split("\n")[0] ?? "").replace(/ \{$/, ""),
        text,
      });
    }
  }
  return result;
}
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

test("keeps the restore layer seal parts equal to the memory seal layer and copies the nonprod base config outside the audit and restore blocks", async () => {
  const repository = await loadRepository("nonprod");
  const restore = await readValues(repository, restoreLayer);
  const memorySeal = await readValues(repository, memorySealLayer);
  const clusterName = repository.environment.kubeContext;
  const base = {
    ...memorySeal,
    server: {
      ...memorySeal.server,
      ha: {
        raft: {
          config: memorySeal.server.ha.raft.config.replace(
            "disable_mlock = true\n",
            `disable_mlock = true\n\ncluster_name = "${clusterName}"\n`,
          ),
        },
      },
    },
  };
  const restoreSections = sections(restore.server.ha.raft.config);
  const memorySealSections = sections(memorySeal.server.ha.raft.config);
  const baseSections = sections(base.server.ha.raft.config);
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
  for (const [header, reason] of Object.entries(restoreDifferences)) {
    assert.ok(
      restoreSections.some(({ header: candidate }) => candidate === header),
      `Missing ${header}: ${reason}`,
    );
  }
  assert.ok(
    restoreSections.some(({ header }) => differenceReason(header) === auditReason),
    `Missing the audit block: ${auditReason}`,
  );
  const namedDifferences = [
    ...new Set(
      [...restoreSections, ...baseSections]
        .map(({ header }) => header)
        .filter((header) => differenceReason(header) !== undefined),
    ),
  ];
  const described = namedDifferences
    .map((header) => `${header} (${differenceReason(header)})`)
    .join(" ");
  const remainder = (items: Section[]): string[] =>
    items
      .filter(({ header }) => differenceReason(header) === undefined)
      .map(({ text }) => text);
  assert.deepEqual(
    remainder(restoreSections),
    remainder(baseSections),
    `The restore layer differs from the nonprod base config outside the named differences. The named differences are: ${described}. Keep the restore layer in step with the nonprod base config.`,
  );
});
