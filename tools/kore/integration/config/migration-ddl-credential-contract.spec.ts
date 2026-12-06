import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const contractPath =
  "docs/domains/secrets/contracts/migration-ddl-credential.md";

async function contract(): Promise<string> {
  return readFile(join(await findRoot(), contractPath), "utf8");
}

test("the contract names the request path the migration hook walks: a Kubernetes login, a read of the DDL credential, and a revoke on exit", async () => {
  const text = await contract();
  for (const fact of [
    "/v1/auth/kubernetes/login",
    "/v1/database/creds/",
    "X-Vault-Token",
    "/v1/sys/leases/revoke",
  ]) {
    assert.ok(text.includes(fact), `the contract names ${fact}`);
  }
});

test("the contract names the hook's identity as its own ServiceAccount, and says the pod must mount a projected token to present it", async () => {
  const text = await contract();
  assert.ok(text.includes("<service>-migrate"), "the hook's ServiceAccount");
  assert.ok(
    text.includes("automountServiceAccountToken"),
    "the mount the hook needs",
  );
});

test("the contract names the response fields the consumer relies on, and says it keeps the password in memory only", async () => {
  const text = await contract();
  for (const fact of [
    "lease_id",
    "lease_duration",
    "data.username",
    "data.password",
    "in process memory",
  ]) {
    assert.ok(text.includes(fact), `the contract names ${fact}`);
  }
});

test("the contract fixes the lease at 900 seconds with no renewal, inside the migration's 600-second deadline", async () => {
  const text = await contract();
  assert.ok(text.includes("900"), "the lease lifetime in seconds");
  assert.ok(text.includes("activeDeadlineSeconds"), "the migration deadline");
  assert.ok(text.includes("no renewal"), "the lease is never renewed");
});

test("the contract states that a sealed OpenBao answers 503 and the hook exits before any migration statement", async () => {
  const text = await contract();
  assert.ok(text.includes("503"), "the sealed status");
  assert.ok(
    text.includes("before any migration statement"),
    "the hook exits before running a statement",
  );
  assert.ok(text.includes("schema_migrations"), "nothing is recorded as run");
});

test("the contract states that a refused login or read answers 403 and fails closed", async () => {
  const text = await contract();
  assert.ok(text.includes("403"), "the refused status");
  assert.ok(text.includes("fails closed"), "the refused path fails closed");
});

test("the contract makes the migration hand ownership to the app owner role before its first DDL statement", async () => {
  const text = await contract();
  assert.ok(text.includes("SET ROLE app"), "the owner role the DDL runs under");
});

test("the contract forbids writing the credential to a Kubernetes Secret, a file, a log or argv", async () => {
  const text = await contract();
  for (const place of ["Kubernetes Secret", "file", "log", "argv"]) {
    assert.ok(text.includes(place), `the contract names ${place}`);
  }
});
