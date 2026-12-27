import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { parse } from "yaml";
import { enabledComponents, featureEnabled, loadRepository } from "./index.js";

const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));

test("the common OpenBao values turn on the chart's auth delegator, which binds each OpenBao pod's own ServiceAccount to system:auth-delegator", async () => {
  const values = parse(
    await readFile(
      `${repositoryRoot}infra/environments/common/values/openbao.yaml`,
      "utf8",
    ),
  ) as { server: { authDelegator: { enabled: boolean } } };
  assert.equal(
    values.server.authDelegator.enabled,
    true,
    "server.authDelegator.enabled must be true, so OpenBao reviews login tokens with its own ServiceAccount",
  );
});

test("no environment enables the openbao component, so no cluster binding renders in any environment today", async () => {
  const names = (
    await readdir(`${repositoryRoot}infra/environments`, {
      withFileTypes: true,
    })
  )
    .filter((entry) => entry.isDirectory() && entry.name !== "common")
    .map((entry) => entry.name)
    .sort();
  assert.ok(
    names.includes("vps") && names.includes("local"),
    "the environments folder must hold the overlays",
  );
  for (const name of names) {
    const repository = await loadRepository(name);
    assert.equal(
      featureEnabled(repository.environment, "openbao"),
      false,
      `${name} must keep the flag openbao off, so the chart value renders nothing`,
    );
    assert.equal(
      enabledComponents(repository).some((c) => c.name === "openbao"),
      false,
      `${name} must not render the openbao component, so no system:auth-delegator binding renders`,
    );
  }
});
