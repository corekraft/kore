import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const flag = "k3s-packaged-addons-off";
const templatePath = "infra/hosts/vps/roles/k3s/templates/config.yaml.j2";

async function readRoot(path: string): Promise<string> {
  return readFile(join(await findRoot(), path), "utf8");
}

function disableList(template: string, flagOn: boolean): string[] {
  const block = template.match(/^disable:\n([\s\S]*?)^#/m)?.[1];
  assert.ok(block, "the template declares a disable list");
  const rendered = block.replace(
    /\{% if k3s_packaged_addons_off \| bool %\}\n([\s\S]*?)\{% endif %\}\n/,
    flagOn ? "$1" : "",
  );
  return rendered
    .split("\n")
    .filter((line) => line.startsWith("  - "))
    .map((line) => line.slice("  - ".length).trim());
}

test("with the flag off the k3s host role disables only traefik and servicelb, leaving metrics-server and gateway-api-crd to k3s as before", async () => {
  const template = await readRoot(templatePath);
  assert.deepEqual(disableList(template, false), ["traefik", "servicelb"]);
});

test("with the flag on the k3s host role also disables metrics-server and gateway-api-crd, so Kore owns both and k3s installs neither", async () => {
  const template = await readRoot(templatePath);
  assert.deepEqual(disableList(template, true), [
    "traefik",
    "servicelb",
    "metrics-server",
    "gateway-api-crd",
  ]);
});

test("the k3s role reads the packaged-add-ons flag from the vps overlay, with no second copy of it in the role", async () => {
  const defaults = await readRoot(
    "infra/hosts/vps/roles/k3s/defaults/main.yaml",
  );
  assert.match(
    defaults,
    /^k3s_packaged_addons_off: "\{\{ k3s_vps_environment\.features\['k3s-packaged-addons-off'\] \| default\(false\) \}\}"$/m,
  );
});

test("k3s-packaged-addons-off is on in vps, off in managed-example, and absent from local", async () => {
  const expected: Record<string, boolean> = { vps: true, "managed-example": false };
  for (const [name, value] of Object.entries(expected)) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[flag], value, name);
  }
  const local = await loadRepository("local");
  assert.equal(local.environment.features?.[flag], undefined);
});

test("the compatibility table says the k3s release ships its own Gateway CRDs and that the host role disables them only while the flag is on", async () => {
  const compatibility = await readRoot("infra/catalog/compatibility.md");
  const line = compatibility
    .split("\n")
    .find((text) => text.includes("Standard-channel CRDs are applied by Kore"));
  assert.ok(line, "the table has a Gateway API row");
  assert.doesNotMatch(compatibility, /k3s ships no Gateway CRDs/);
  assert.match(line, /v1\.6\.3/);
  assert.match(line, new RegExp(`${flag} flag is on`));
});
