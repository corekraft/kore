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
const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

test("postgresql-image-mirror is on only in vps, which has a recorded live outcome, and is off in nonprod and prod, so no other overlay's PostgreSQL chart takes a mirror repository", async () => {
  for (const name of overlays) {
    const repository = await loadRepository(name);
    const on = name === "vps";
    assert.equal(repository.environment.features?.[flag], on, name);
    assert.equal(featureEnabled(repository.environment, flag), on, name);
  }
});

test("postgresql-image-mirror applies to vps, managed-example, nonprod and prod, and is not applicable to local, because the local overlay names no platformMirror", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, [
    "local",
    "vps",
    "managed-example",
    "nonprod",
    "prod",
  ]);
  assert.deepEqual(entry?.notApplicable, ["local"]);
  assert.ok(appliedFlags(flags, "vps").includes(flag), "vps applies the flag");
  assert.ok(
    appliedFlags(flags, "managed-example").includes(flag),
    "managed-example applies the flag",
  );
  assert.ok(appliedFlags(flags, "nonprod").includes(flag), "nonprod");
  assert.ok(appliedFlags(flags, "prod").includes(flag), "prod");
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
