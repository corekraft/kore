import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const HOST_DIR = "infra/hosts/vps";
const REBOOT_ACTION =
  /systemctl (reboot|kexec)|\bshutdown -r\b|\/sbin\/reboot|ansible\.builtin\.reboot|reboot\.yaml|Automatic-Reboot\s+"true"/;

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

async function hostFiles(): Promise<string[]> {
  const root = await findRoot();
  const entries = await readdir(join(root, HOST_DIR), {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)));
}

test("no file under infra/hosts/vps reboots the host, and none names the removed reboot playbook", async () => {
  const files = await hostFiles();
  assert.ok(
    files.includes(`${HOST_DIR}/roles/base/tasks/main.yaml`),
    "the scan reads the base role",
  );
  assert.ok(files.length > 10, "the scan reads the host's files");
  for (const path of files) {
    assert.doesNotMatch(
      await readRoot(path),
      REBOOT_ACTION,
      `${path} does not reboot the host or name the removed reboot playbook`,
    );
  }
});
