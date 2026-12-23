import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

test("the vps host has no incus role directory, so no role can apply it", async () => {
  const root = await findRoot();
  await assert.rejects(
    access(join(root, "infra/hosts/vps/roles/incus")),
    { code: "ENOENT" },
    "infra/hosts/vps/roles/incus is removed: the kore-epyc playbook installs Incus through epyc-vms",
  );
});

test("the kore-epyc playbook names no incus role and keeps its epyc roles", async () => {
  const playbook = await readRoot("infra/hosts/vps/epyc.yaml");
  assert.doesNotMatch(playbook, /^\s*-\s*(role:\s*)?incus\s*$/m);
  assert.match(playbook, /^\s*-\s*epyc-storage\s*$/m);
  assert.match(playbook, /^\s*-\s*epyc-vms\s*$/m);
  assert.match(playbook, /^\s*-\s*epyc-network\s*$/m);
  assert.match(playbook, /^\s*-\s*epyc-ingress\s*$/m);
});
