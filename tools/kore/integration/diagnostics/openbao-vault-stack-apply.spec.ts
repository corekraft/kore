import assert from "node:assert/strict";
import { test } from "vitest";
import {
  initialised,
  nonprodName,
  tofu,
} from "./openbao-vault-stack-runner.js";
import { startFakeOpenBao } from "./openbao-vault-stack-support.js";

test("a second plan after a good apply is empty", async () => {
  const server = await startFakeOpenBao(18640, nonprodName);
  try {
    const { directory, targetAddress } = await initialised(18640, nonprodName);
    const apply = await tofu(directory, targetAddress, [
      "apply",
      "-input=false",
      "-auto-approve",
    ]);
    assert.equal(apply.code, 0, apply.out);
    const plan = await tofu(directory, targetAddress, [
      "plan",
      "-input=false",
      "-detailed-exitcode",
    ]);
    assert.equal(plan.code, 0, plan.out);
  } finally {
    server.close();
  }
}, 300_000);

test("a saved plan that writes is refused when the target's name changed after the plan, and writes nothing", async () => {
  const server = await startFakeOpenBao(18641, nonprodName);
  try {
    const { directory, targetAddress } = await initialised(18641, nonprodName);
    const plan = await tofu(directory, targetAddress, [
      "plan",
      "-input=false",
      "-out=plan.bin",
      "-detailed-exitcode",
    ]);
    assert.equal(plan.code, 2, plan.out);
    server.state.sanitized = { cluster_name: "prod-openbao" };
    const writesBefore = server.state.writes.length;
    const apply = await tofu(directory, targetAddress, [
      "apply",
      "-input=false",
      "-auto-approve",
      "plan.bin",
    ]);
    assert.equal(apply.code, 1, apply.out);
    assert.match(apply.out, /applies only to the cluster that expected_cluster_name names/);
    assert.equal(server.state.writes.length, writesBefore);
  } finally {
    server.close();
  }
}, 300_000);

test("a fresh plan against a target that reports another name is refused", async () => {
  const server = await startFakeOpenBao(18642, "prod-openbao");
  try {
    const { directory, targetAddress } = await initialised(
      18642,
      "prod-openbao",
    );
    const plan = await tofu(directory, targetAddress, ["plan", "-input=false"]);
    assert.equal(plan.code, 1, plan.out);
    assert.match(plan.out, /applies only to the cluster that expected_cluster_name names/);
  } finally {
    server.close();
  }
}, 300_000);

test("a plan that would replace one of the five OpenBao objects is refused by prevent_destroy", async () => {
  const server = await startFakeOpenBao(18643, nonprodName);
  try {
    const { directory, targetAddress } = await initialised(18643, nonprodName);
    const apply = await tofu(directory, targetAddress, [
      "apply",
      "-input=false",
      "-auto-approve",
    ]);
    assert.equal(apply.code, 0, apply.out);
    const plan = await tofu(directory, targetAddress, [
      "plan",
      "-input=false",
      "-replace=vault_auth_backend.kubernetes",
    ]);
    assert.equal(plan.code, 1, plan.out);
    assert.match(plan.out, /prevent_destroy/);
  } finally {
    server.close();
  }
}, 300_000);
