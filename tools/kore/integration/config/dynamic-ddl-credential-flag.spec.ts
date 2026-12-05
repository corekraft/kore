import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  featureEnabled,
  flagEntry,
  loadRepository,
  requiredFlags,
} from "../../src/config/index.js";

const flag = "dynamic-ddl-credential";
const overlays = ["local", "vps", "managed-example"];

test("dynamic-ddl-credential is declared false in every overlay, so the migration DDL credential stays static until a recorded live outcome", async () => {
  for (const name of overlays) {
    const repository = await loadRepository(name);
    assert.equal(repository.environment.features?.[flag], false, name);
    assert.equal(featureEnabled(repository.environment, flag), false, name);
  }
});

test("dynamic-ddl-credential is a feature flag that applies to vps, and is not applicable to local or managed-example", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "vps", "managed-example"]);
  assert.deepEqual(entry?.notApplicable, ["local", "managed-example"]);
  assert.ok(appliedFlags(flags, "vps").includes(flag), "vps applies the flag");
  assert.equal(appliedFlags(flags, "local").includes(flag), false, "local");
  assert.equal(
    appliedFlags(flags, "managed-example").includes(flag),
    false,
    "managed-example",
  );
});

test("dynamic-ddl-credential needs openbao and database-role-split, because the credential is OpenBao's and the role it replaces is the split's", async () => {
  const { flags } = await loadRepository("local");
  assert.deepEqual(requiredFlags(flags, flag), [
    "openbao",
    "database-role-split",
  ]);
});
