import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { backupFlags } from "./backup-target.js";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];
const runbookPath = "docs/operations/seaweedfs-credentials.md";
const backupsPath = "docs/operations/backups.md";

async function readRepositoryFile(path: string): Promise<string> {
  return readFile(`${repositoryRoot}${path}`, "utf8");
}

test("the runbook names the backup namespace and the write Secret by their config names, not by copied literals", async () => {
  const runbook = await readRepositoryFile(runbookPath);
  assert.match(runbook, /`backupCopyNamespace`/);
  assert.match(runbook, /`backup\.target\.credentials\.secret`/);
  assert.doesNotMatch(runbook, /kore-backup/);
  assert.doesNotMatch(runbook, /backup-write/);
});

test("the config names the runbook cites exist in the config domain", async () => {
  const chartDelivery = await readRepositoryFile(
    "tools/kore/src/config/chart-delivery.ts",
  );
  const backupTarget = await readRepositoryFile(
    "tools/kore/src/config/backup-target.ts",
  );
  const vpsEnvironment = await readRepositoryFile(
    "infra/environments/vps/environment.yaml",
  );
  assert.match(chartDelivery, /^export const backupCopyNamespace = /m);
  assert.match(backupTarget, /^export const backupFlags = /m);
  assert.match(vpsEnvironment, /"credentials": \{ "secret": "backup-write" \}/);
});

test("the runbook holds no secret value", async () => {
  const runbook = await readRepositoryFile(runbookPath);
  assert.doesNotMatch(
    runbook,
    /AKIA[0-9A-Z]{16}|AGE-SECRET-KEY-|-----BEGIN|\bage1[0-9a-z]{20,}/,
  );
});

test("the runbook lists the owner steps in order: write key, Secret, drill identities, then their removal", async () => {
  const runbook = await readRepositoryFile(runbookPath);
  const headings = [
    "## Make the box write key",
    "## Copy the write key into the Secret",
    "## Add the drill identities",
    "## Remove the drill identities",
  ];
  let previous = -1;
  for (const heading of headings) {
    const at = runbook.indexOf(heading);
    assert.ok(at > previous, `missing or out of order: ${heading}`);
    previous = at;
  }
});

test("the runbook keeps the backup flags off", async () => {
  const runbook = await readRepositoryFile(runbookPath);
  assert.match(runbook, /stay off/);
});

test("no environment overlay turns the database-backups flag on", async () => {
  assert.ok(backupFlags.includes("database-backups"));
  for (const overlay of overlays) {
    const environment = await readRepositoryFile(
      `infra/environments/${overlay}/environment.yaml`,
    );
    assert.doesNotMatch(
      environment,
      /"database-backups": true/,
      `${overlay} turns database-backups on; it must stay off until a live proof`,
    );
  }
});

test("the backups runbook links to the credentials runbook", async () => {
  const backups = await readRepositoryFile(backupsPath);
  assert.match(backups, /\]\(seaweedfs-credentials\.md\)/);
});
