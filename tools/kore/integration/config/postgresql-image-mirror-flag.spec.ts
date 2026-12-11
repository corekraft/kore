import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  featureEnabled,
  flagEntry,
  loadRepository,
  notApplicableReason,
} from "../../src/config/index.js";

const flag = "postgresql-image-mirror";
const overlays = ["local", "vps", "managed-example"];

test("postgresql-image-mirror is declared false in every overlay, so the PostgreSQL chart takes no mirror repository until a recorded live outcome", async () => {
  for (const name of overlays) {
    const repository = await loadRepository(name);
    assert.equal(repository.environment.features?.[flag], false, name);
    assert.equal(featureEnabled(repository.environment, flag), false, name);
  }
});

test("postgresql-image-mirror applies to vps and managed-example, and is not applicable to local, because the local overlay names no platformMirror", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local", "vps", "managed-example"]);
  assert.deepEqual(entry?.notApplicable, ["local"]);
  assert.ok(appliedFlags(flags, "vps").includes(flag), "vps applies the flag");
  assert.ok(
    appliedFlags(flags, "managed-example").includes(flag),
    "managed-example applies the flag",
  );
  assert.equal(appliedFlags(flags, "local").includes(flag), false, "local");
});

test("postgresql-image-mirror reports the reason local is not applicable, naming the missing platformMirror", async () => {
  const { flags } = await loadRepository("local");
  assert.equal(
    notApplicableReason(flags, flag, "local"),
    "The local overlay names no platformMirror, so there is no mirror repository to hand the PostgreSQL chart.",
  );
  assert.equal(notApplicableReason(flags, flag, "vps"), undefined);
});
