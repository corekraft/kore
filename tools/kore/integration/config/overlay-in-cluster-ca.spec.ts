import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

const mirrorValuesOn = { features: { "overlay-mirror-values": true } };

async function overlayValues(
  name: string,
  component: string,
): Promise<Record<string, unknown>> {
  const repository = await loadRepository(name, undefined, mirrorValuesOn);
  const merged: Record<string, unknown> = {};
  for (const path of repository.environment.componentValues?.[component] ??
    []) {
    Object.assign(
      merged,
      JSON.parse(await readFile(join(repository.root, path), "utf8")),
    );
  }
  return merged;
}

for (const name of ["nonprod", "prod"]) {
  test(`the ${name} overlay names the kore-local-ca issuer for kore-platform-config, as the vps overlay does`, async () => {
    const values = await overlayValues(name, "kore-platform-config");
    assert.deepEqual(values.issuer, { name: "kore-local-ca" });
  });
}
