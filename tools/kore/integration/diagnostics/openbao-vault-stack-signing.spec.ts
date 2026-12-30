import assert from "node:assert/strict";
import { test } from "vitest";
import {
  initialised,
  nonprodName,
  tofu,
} from "./openbao-vault-stack-runner.js";
import { startFakeOpenBao } from "./openbao-vault-stack-support.js";

const flagOn = "-var=database_backups=true";

function deletedAddresses(planJson: string): string[] {
  const plan = JSON.parse(planJson) as {
    resource_changes?: { address: string; change: { actions: string[] } }[];
  };
  return (plan.resource_changes ?? [])
    .filter((change) => change.change.actions.includes("delete"))
    .map((change) => change.address)
    .sort();
}

test("after the flag was true, the flag off with the key retained removes the signing role and policy and keeps the mount and the key", async () => {
  const server = await startFakeOpenBao(18650, nonprodName);
  try {
    const { directory, targetAddress } = await initialised(18650, nonprodName);
    const apply = await tofu(directory, targetAddress, [
      "apply",
      "-input=false",
      "-auto-approve",
      flagOn,
    ]);
    assert.equal(apply.code, 0, apply.out);
    const plan = await tofu(directory, targetAddress, [
      "plan",
      "-input=false",
      "-detailed-exitcode",
      "-out=plan.bin",
      "-var=database_backups=false",
      "-var=dump_signing_key_retained=true",
    ]);
    assert.equal(plan.code, 2, plan.out);
    const shown = await tofu(directory, targetAddress, [
      "show",
      "-json",
      "plan.bin",
    ]);
    assert.equal(shown.code, 0, shown.out);
    assert.deepEqual(deletedAddresses(shown.out), [
      "vault_kubernetes_auth_backend_role.dump_signing[0]",
      "vault_policy.dump_signing[0]",
    ]);
  } finally {
    server.close();
  }
}, 300_000);

test("after the flag was true, the flag off with the key not retained is refused by prevent_destroy, and the plan writes nothing", async () => {
  const server = await startFakeOpenBao(18651, nonprodName);
  try {
    const { directory, targetAddress } = await initialised(18651, nonprodName);
    const apply = await tofu(directory, targetAddress, [
      "apply",
      "-input=false",
      "-auto-approve",
      flagOn,
    ]);
    assert.equal(apply.code, 0, apply.out);
    const writesBefore = server.state.writes.length;
    const plan = await tofu(directory, targetAddress, [
      "plan",
      "-input=false",
      "-detailed-exitcode",
      "-var=database_backups=false",
    ]);
    assert.equal(plan.code, 1, plan.out);
    assert.match(plan.out, /prevent_destroy/);
    assert.match(plan.out, /vault_mount\.dump_signing/);
    assert.equal(server.state.writes.length, writesBefore);
  } finally {
    server.close();
  }
}, 300_000);
