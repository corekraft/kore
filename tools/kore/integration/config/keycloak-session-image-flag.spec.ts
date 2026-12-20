import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  appliedFlags,
  findRoot,
  flagEntry,
  loadRepository,
} from "../../src/config/index.js";

const flag = "keycloak-session-image";
const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

test("the catalog declares keycloak-session-image as a feature flag that applies to every overlay and requires nothing", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, overlays);
  assert.equal(entry?.requires, undefined);
  assert.equal(entry?.notApplicable, undefined);
});

test("each overlay sets keycloak-session-image to false", async () => {
  for (const name of overlays) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[flag], false, name);
  }
});

test("keycloak-session-image is one of the flags that apply to vps in the loaded manifest", async () => {
  const { flags } = await loadRepository("vps");
  assert.ok(appliedFlags(flags, "vps").includes(flag));
});

test("no chart reads keycloak-session-image yet, because the catalog entry of the image and the chart wiring come in a later change", async () => {
  const root = await findRoot();
  const files = (await readdir(join(root, "infra/charts"), { recursive: true }))
    .filter((name) => /\.(ya?ml|tpl|json)$/.test(name))
    .map((name) => join(root, "infra/charts", name));
  for (const file of files) {
    assert.doesNotMatch(await readFile(file, "utf8"), new RegExp(flag), file);
  }
});
