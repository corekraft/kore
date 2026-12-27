import assert from "node:assert/strict";
import { test } from "vitest";
import {
  connectionSecretKeys,
  madeByRun,
  noteRunVolumes,
  noteVolumes,
  startLedger,
} from "./storage-run-support.js";

const FLAG_ON = { features: { "database-routes": true } };
const FLAG_OFF = { features: { "database-routes": false } };

test("with database-routes on, the connection Secret of a storage claim has the nine keys the composition writes", () => {
  assert.deepEqual(connectionSecretKeys(FLAG_ON), [
    "database",
    "externalHost",
    "externalPort",
    "externalSslmode",
    "host",
    "passwordSecretRef",
    "port",
    "sslmode",
    "username",
  ]);
});

test("with database-routes off, the connection Secret of a storage claim has the six keys it had before the flag", () => {
  assert.deepEqual(connectionSecretKeys(FLAG_OFF), [
    "database",
    "host",
    "passwordSecretRef",
    "port",
    "sslmode",
    "username",
  ]);
});

test("with no database-routes entry in the features, the connection Secret has the six keys", () => {
  assert.deepEqual(connectionSecretKeys({}), [
    "database",
    "host",
    "passwordSecretRef",
    "port",
    "sslmode",
    "username",
  ]);
});

test("a volume that appears after the run starts its claims is noted as made by the run", () => {
  const ledger = startLedger(["persistentvolume/pvc-older"]);
  noteVolumes(ledger, [
    "persistentvolume/pvc-older",
    "persistentvolume/pvc-this-run",
  ]);
  assert.deepEqual(madeByRun(ledger), ["persistentvolume/pvc-this-run"]);
});

test("a volume the namespace already had before the run is never noted as made by the run", () => {
  const ledger = startLedger(["persistentvolume/pvc-older"]);
  noteVolumes(ledger, ["persistentvolume/pvc-older"]);
  assert.deepEqual(madeByRun(ledger), []);
});

test("a read of the volumes that works notes the volumes it finds and reports no problem", async () => {
  const ledger = startLedger(["persistentvolume/pvc-older"]);
  const problem = await noteRunVolumes(ledger, async () => [
    "persistentvolume/pvc-older",
    "persistentvolume/pvc-this-run",
  ]);
  assert.equal(problem, undefined);
  assert.deepEqual(madeByRun(ledger), ["persistentvolume/pvc-this-run"]);
});

test("a failed read of the volumes notes nothing, names the failure and resolves, so the cleanup goes on", async () => {
  const ledger = startLedger(["persistentvolume/pvc-older"]);
  const problem = await noteRunVolumes(ledger, async () => {
    throw new Error("kubectl get persistentvolumes: connection refused");
  });
  assert.deepEqual(madeByRun(ledger), []);
  assert.match(problem ?? "", /connection refused/);
  assert.match(problem ?? "", /kubectl get persistentvolumes/);
});
