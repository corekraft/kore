import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

test("the k3s host flag applies to the nonprod and prod overlays in the flag catalog", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, "k3s-kubelet-reserves");
  assert.ok(entry?.applies.includes("nonprod"));
  assert.ok(entry?.applies.includes("prod"));
});

test("openbao applies to the local, nonprod and prod overlays, and stays off managed-example", async () => {
  const { flags } = await loadRepository("local");
  const openbao = flagEntry(flags, "openbao");
  assert.ok(openbao?.applies.includes("local"));
  assert.ok(openbao?.applies.includes("nonprod"));
  assert.ok(openbao?.applies.includes("prod"));
  assert.deepEqual(openbao?.notApplicable, ["managed-example"]);
});

test("in-cluster-ca applies to the nonprod and prod overlays in the flag catalog", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, "in-cluster-ca");
  assert.ok(entry?.applies.includes("nonprod"));
  assert.ok(entry?.applies.includes("prod"));
});

test("gateway-namespace-marks applies to the nonprod and prod overlays in the flag catalog, so a managed run marks the Gateway namespace for Helm", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, "gateway-namespace-marks");
  assert.ok(entry?.applies.includes("nonprod"));
  assert.ok(entry?.applies.includes("prod"));
});

test("database-backups applies to the nonprod and prod overlays, and stays off local and managed-example", async () => {
  const { flags } = await loadRepository("local");
  const backups = flagEntry(flags, "database-backups");
  assert.ok(backups?.applies.includes("nonprod"));
  assert.ok(backups?.applies.includes("prod"));
  assert.deepEqual(backups?.notApplicable, ["local", "managed-example"]);
});

test("otlp-route is not applicable to the nonprod and prod overlays, as it is not to vps", async () => {
  const { flags } = await loadRepository("local");
  const otlp = flagEntry(flags, "otlp-route");
  assert.ok(otlp?.applies.includes("nonprod"));
  assert.ok(otlp?.applies.includes("prod"));
  assert.ok(otlp?.notApplicable?.includes("nonprod"));
  assert.ok(otlp?.notApplicable?.includes("prod"));
  assert.ok(otlp?.notApplicable?.includes("vps"));
});
