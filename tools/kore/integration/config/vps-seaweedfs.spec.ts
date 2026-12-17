import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const roleDir = "infra/hosts/vps/roles/seaweedfs";

async function readRepo(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

test("the vps overlay declares the backup target as interim, since it shares the host's disks", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.backup?.target.kind, "interim");
});

test("database-backups stays off in the vps overlay, so the SeaweedFS role changes nothing", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.features?.["database-backups"], false);
});

test("site.yaml converges the SeaweedFS role only while database-backups is on", async () => {
  const site = await readRepo("infra/hosts/vps/site.yaml");
  assert.match(
    site,
    /kore_database_backups_flag: >-\n\s+\{\{ \(lookup\('ansible\.builtin\.file', playbook_dir ~ '\/\.\.\/\.\.\/environments\/vps\/environment\.yaml'\)\n\s+\| from_yaml\)\.features\['database-backups'\] \| default\(false\) \}\}/,
  );
  assert.match(
    site,
    /- role: seaweedfs\n\s+when: kore_database_backups_flag \| bool/,
  );
});

test("the role pins SeaweedFS 4.58 by the sha256 of its linux_amd64 archive", async () => {
  const defaults = await readRepo(`${roleDir}/defaults/main.yaml`);
  assert.match(defaults, /^seaweedfs_version: "4\.58"$/m);
  assert.match(
    defaults,
    /^seaweedfs_sha256: "3cb3b788cd8fee3405599af32ac06a47f19d9087b4beed57239befe765f2b7d7"$/m,
  );
});

test("the weed server binds its services to the bridge address and to no other interface", async () => {
  const unit = await readRepo(`${roleDir}/templates/seaweedfs.service.j2`);
  assert.match(unit, /-ip\.bind=\{\{ seaweedfs_address \}\}/);
  assert.match(unit, /-s3\.ip\.bind=\{\{ seaweedfs_address \}\}/);
  assert.doesNotMatch(unit, /0\.0\.0\.0/);
});

test("the role README says plainly that SeaweedFS shares the host's disks and is not off-host", async () => {
  const readme = await readRepo(`${roleDir}/README.md`);
  assert.match(readme, /shares the host's disks/);
  assert.match(readme, /not off-host/);
});
