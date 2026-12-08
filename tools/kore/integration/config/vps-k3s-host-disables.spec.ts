import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

test("the k3s host role disables exactly the four add-ons Kore owns: traefik, servicelb, metrics-server and gateway-api-crd", async () => {
  const root = await findRoot();
  const template = await readFile(
    join(root, "infra/hosts/vps/roles/k3s/templates/config.yaml.j2"),
    "utf8",
  );
  const block = template.match(/^disable:\n((?: {2}- .+\n)+)/m)?.[1];
  assert.ok(block, "the template declares a disable list");
  assert.deepEqual(
    block
      .trimEnd()
      .split("\n")
      .map((line) => line.trim()),
    ["- traefik", "- servicelb", "- metrics-server", "- gateway-api-crd"],
  );
});
