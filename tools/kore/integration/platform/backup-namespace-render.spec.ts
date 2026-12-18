import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { renderDelivery } from "../platform-config-delivery-project-support.js";
import {
  copyFacts,
  renderPlatformConfig,
  vpsRepository,
} from "../contracts/secrets/backup-copy-support.js";

const hash = (text: string): string =>
  createHash("sha256").update(text).digest("hex");

const mainRenders: Record<string, string> = {
  "platform-config nonprod":
    "9ee7a9448bf01a7d7b71b6533bda79997f53fd40667e01fc5140c8916cf0f682",
  "platform-config prod":
    "fa29add19f0ab6f9f67cad534d16b08621004c0ce3178bc27b5afbe7e0e8c5fb",
  "platform-config vps":
    "d646555938e8105ff5e115df2fe78499d0a2feb9f752ad8f83a9f62b038729cb",
};

const environments = ["nonprod", "prod", "vps"];

function offRepository(environment: string): Promise<Repository> {
  return environment === "vps"
    ? vpsRepository(false)
    : loadRepository(environment);
}

function documents(text: string): string[] {
  return text.split(/^---$/m).filter((document) => /^kind: /m.test(document));
}

function namespaceNamed(text: string, name: string): string | undefined {
  return documents(text).find(
    (document) =>
      /^kind: Namespace$/m.test(document) &&
      new RegExp(`^  name: ${name}$`, "m").test(document),
  );
}

function withoutFlag(repository: Repository, flag: string): Repository {
  const features = { ...repository.environment.features };
  delete features[flag];
  return {
    ...repository,
    environment: { ...repository.environment, features },
  };
}

function withoutFlagEntry(text: string, flag: string): string {
  return text
    .replaceAll(`"${flag}":false,`, "")
    .replaceAll(`,"${flag}":false`, "");
}

function assertFlagOffDelivery(flagOff: string, flagAbsent: string): void {
  assert.equal(
    flagAbsent,
    withoutFlagEntry(flagOff, "database-backups"),
    "the platform-config-delivery render with database-backups off equals the render with it absent, once the flag's own entry in the rendered features map is removed",
  );
  assert.equal(
    namespaceNamed(flagOff, "kore-backup"),
    undefined,
    "the platform-config-delivery render with database-backups off holds no Namespace kore-backup",
  );
}

test("with database-backups on, the render holds the Namespace kore-backup with the sync wave -1", async () => {
  const rendered = renderPlatformConfig(await vpsRepository(true, copyFacts));
  const namespace = namespaceNamed(rendered, "kore-backup");
  assert.ok(
    namespace,
    "the platform-config render holds the Namespace kore-backup",
  );
  assert.match(
    namespace,
    /^  annotations:\n    argocd\.argoproj\.io\/sync-wave: "-1"$/m,
    "the Namespace kore-backup carries the Argo CD sync wave -1",
  );
});

test("with database-backups on, every other platform-config resource stays at the default wave, after the Namespace kore-backup", async () => {
  const rendered = renderPlatformConfig(await vpsRepository(true, copyFacts));
  const namespace = namespaceNamed(rendered, "kore-backup");
  assert.ok(
    namespace,
    "the platform-config render holds the Namespace kore-backup",
  );
  const others = documents(rendered).filter(
    (document) => document !== namespace,
  );
  assert.ok(others.length > 0, "the render holds other resources");
  assert.deepEqual(
    others.filter((document) => /sync-wave/.test(document)),
    [],
    "no other platform-config resource carries an Argo CD sync wave, so each sits after wave -1",
  );
});

test("with database-backups off, the render holds no Namespace kore-backup", async () => {
  const rendered = renderPlatformConfig(await vpsRepository(false));
  assert.equal(namespaceNamed(rendered, "kore-backup"), undefined);
  assert.doesNotMatch(rendered, /sync-wave/);
});

test.each(environments)(
  "with database-backups off in %s, platform-config renders byte-identical to main",
  async (environment) => {
    const repository = await offRepository(environment);
    assert.equal(repository.environment.features?.["database-backups"], false);
    assert.equal(
      hash(renderPlatformConfig(repository)),
      mainRenders[`platform-config ${environment}`],
    );
  },
);

test.each(environments)(
  "with database-backups off in %s, platform-config-delivery renders the same as with the flag absent",
  async (environment) => {
    const off = await offRepository(environment);
    assert.equal(off.environment.features?.["database-backups"], false);
    const absent = withoutFlag(off, "database-backups");
    assert.equal(absent.environment.features?.["database-backups"], undefined);
    const flagOff = (await renderDelivery(off)).docs.join("\n---\n");
    const flagAbsent = (await renderDelivery(absent)).docs.join("\n---\n");
    assertFlagOffDelivery(flagOff, flagAbsent);
  },
);

test("refuses a flag-off delivery render that carries the Namespace kore-backup, even when the flag-absent render matches it", () => {
  const carriesNamespace = [
    "apiVersion: v1",
    "kind: Namespace",
    "metadata:",
    "  name: kore-backup",
    "  annotations:",
    '    argocd.argoproj.io/sync-wave: "-1"',
  ].join("\n");
  assert.throws(
    () => assertFlagOffDelivery(carriesNamespace, carriesNamespace),
    /kore-backup/,
  );
});

test("refuses a flag-off delivery render that differs from the flag-absent render", () => {
  const off = "kind: ConfigMap\nmetadata:\n  name: kore-platform\n";
  const absent = "kind: ConfigMap\nmetadata:\n  name: kore-platform-next\n";
  assert.throws(() => assertFlagOffDelivery(off, absent));
});
