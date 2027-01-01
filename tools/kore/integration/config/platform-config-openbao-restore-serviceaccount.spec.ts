import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const chartPath = "infra/charts/platform-config";
const templateFile = "templates/openbao-restore-serviceaccount.yaml";
const restoreFlag = "openbao-restore-login";
const backupsFlag = "database-backups";
const accountName = "kore-backup-openbao-restore";
const accountNamespace = "kore-backup";

interface Manifest {
  apiVersion?: string;
  kind?: string;
  automountServiceAccountToken?: boolean;
  metadata?: {
    name?: string;
    namespace?: string;
    labels?: Record<string, string>;
  };
}

const backupInputs = {
  backupFacts: { targetKind: "off-host", services: {} },
  backupJob: {
    schedule: "03:30",
    credentialSecret: "backup-write",
    recipients: ["age1example"],
    image:
      "ghcr.io/corekraft/kore/kore-backup@sha256:f14a740bf3c4a4e461bd8fcbf73ecb7c6cd6318c55497a02d0522fbfe17fe448",
    target: {
      endpoint: "https://s3.example.com",
      bucket: "kore-backups",
      region: "auto",
      pathStyle: true,
      kind: "off-host",
    },
    databases: [],
  },
  backupCopyDocuments: [
    {
      apiVersion: "v1",
      kind: "ConfigMap",
      metadata: { name: "fixture-copy" },
    },
  ],
};

async function render(
  directory: string,
  restore: boolean,
  backups: boolean,
): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-config",
    directory,
    "--namespace",
    "kore-system",
    "--set",
    "gateway.className=agentgateway",
    "--set",
    "gateway.hostname=kore.example.com",
    "--set",
    "gateway.platformHostname=platform.example.com",
    "--set-json",
    `features=${JSON.stringify({
      [restoreFlag]: restore,
      [backupsFlag]: backups,
    })}`,
    "--set-json",
    `backupFacts=${JSON.stringify(backupInputs.backupFacts)}`,
    "--set-json",
    `backupJob=${JSON.stringify(backupInputs.backupJob)}`,
    "--set-json",
    `backupCopyDocuments=${JSON.stringify(backupInputs.backupCopyDocuments)}`,
  ]);
  return stdout;
}

function documents(rendered: string): Manifest[] {
  return parseAllDocuments(rendered)
    .map((document) => document.toJS() as Manifest | null)
    .filter((manifest): manifest is Manifest => manifest !== null);
}

function restoreAccounts(rendered: string): Manifest[] {
  return documents(rendered).filter(
    (manifest) =>
      manifest.kind === "ServiceAccount" &&
      manifest.metadata?.name === accountName,
  );
}

async function chart(): Promise<string> {
  return join(await findRoot(), chartPath);
}

test("with both flags off the chart renders byte-identical to the chart without the restore ServiceAccount template", async () => {
  const original = await chart();
  const without = await mkdtemp(join(tmpdir(), "kore-platform-config-"));
  try {
    await cp(original, without, { recursive: true });
    await rm(join(without, templateFile), { force: true });
    assert.equal(
      await render(original, false, false),
      await render(without, false, false),
    );
  } finally {
    await rm(without, { recursive: true, force: true });
  }
});

test("with both flags on the chart declares one restore ServiceAccount in the backup namespace, and no other document names it", async () => {
  const rendered = await render(await chart(), true, true);
  const accounts = restoreAccounts(rendered);
  assert.equal(
    accounts.length,
    1,
    `the chart must render one ServiceAccount named ${accountName} while ${restoreFlag} and ${backupsFlag} are on`,
  );
  assert.equal(
    accounts[0]?.metadata?.namespace,
    accountNamespace,
    `${accountName} must render in the namespace ${accountNamespace}, from backupJobs.namespace`,
  );
  assert.deepEqual(
    accounts[0]?.metadata?.labels,
    { "app.kubernetes.io/managed-by": "Helm" },
    `${accountName} must carry the Helm label that the other chart ServiceAccounts carry`,
  );
  assert.equal(
    accounts[0]?.automountServiceAccountToken,
    false,
    `${accountName} must mount no token, because the controller asks for a short token by itself`,
  );
  const naming = documents(rendered).filter((manifest) =>
    JSON.stringify(manifest).includes(accountName),
  );
  assert.equal(
    naming.length,
    1,
    `only the ServiceAccount ${accountName} must name it: add no RoleBinding and no token mount`,
  );
});

test("with openbao-restore-login on and database-backups off the restore ServiceAccount does not render", async () => {
  const rendered = await render(await chart(), true, false);
  assert.deepEqual(
    restoreAccounts(rendered),
    [],
    `${accountName} must not render while ${backupsFlag} is off, because its namespace does not exist without that flag`,
  );
});

test("with openbao-restore-login off and database-backups on the restore ServiceAccount does not render", async () => {
  const rendered = await render(await chart(), false, true);
  assert.deepEqual(
    restoreAccounts(rendered),
    [],
    `${accountName} must not render while ${restoreFlag} is off`,
  );
});
