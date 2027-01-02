import { expect, test } from "vitest";
import { judgeDrillRecord } from "../security/index.js";
import {
  CIPHER,
  IDENTITY,
  MANIFEST_KEY,
  NOW,
  OBJECT,
  OTHER_OPENBAO,
  drillRecord,
  madeUpReader,
  manifestOf,
  options,
} from "./restore-openbao-read.fixture.js";

test("drillRecord with no changes is the default record that judgeDrillRecord accepts at NOW", () => {
  expect(drillRecord()).toEqual({
    fact: "restoreDrillPassed",
    environment: "nonprod",
    drillName: "rebuild-rehearsal",
    date: "2026-12-20T09:30:00Z",
    snapshotId: "2026-12-20T04-05-06Z",
    sealKeyId: "seal-one",
    passed: true,
  });
  expect(judgeDrillRecord(drillRecord(), NOW)).toBe(true);
});

test("drillRecord applies the given fields and keeps every other default", () => {
  expect(
    drillRecord({
      drillName: "second-rehearsal",
      passed: false,
      snapshotId: "2026-12-21T05-06-07Z",
    }),
  ).toEqual({
    fact: "restoreDrillPassed",
    environment: "nonprod",
    drillName: "second-rehearsal",
    date: "2026-12-20T09:30:00Z",
    snapshotId: "2026-12-21T05-06-07Z",
    sealKeyId: "seal-one",
    passed: false,
  });
});

test("the NOW instant is 2026-12-20 12:05:06 UTC and the identity is the controller key file", () => {
  expect(NOW.toISOString()).toBe("2026-12-20T12:05:06.000Z");
  expect(IDENTITY).toBe("/keys/controller.txt");
});

test("the snapshot object keys name the nonprod OpenBao snapshot, its manifest and the other environment", () => {
  expect(OBJECT).toBe(
    "nonprod/kore-openbao/openbao/raft/2026-12-20T04-05-06Z.snap.age",
  );
  expect(MANIFEST_KEY).toBe(`${OBJECT}.manifest.json`);
  expect(OTHER_OPENBAO).toBe(
    "nonprod/other/other/raft/2026-12-20T04-05-06Z.snap.age",
  );
  expect(CIPHER).toBe("-----BEGIN AGE ENCRYPTED FILE-----\nabc\n");
});

test("manifestOf with no changes describes the nonprod snapshot sealed by seal-one", () => {
  const manifest = JSON.parse(manifestOf());
  expect(manifest).toMatchObject({
    environment: "nonprod",
    createdAt: "2026-12-20T04:05:06.000Z",
    sealKeyId: "seal-one",
    artifact: {
      file: "2026-12-20T04-05-06Z.snap.age",
      bytes: Buffer.byteLength(CIPHER),
    },
  });
});

test("manifestOf applies the environment, seal key and ciphertext that it is given", () => {
  const manifest = JSON.parse(
    manifestOf({
      environment: "prod",
      sealKeyId: "seal-two",
      ciphertext: "short",
    }),
  );
  expect(manifest).toMatchObject({
    environment: "prod",
    sealKeyId: "seal-two",
    artifact: { bytes: Buffer.byteLength("short") },
  });
});

test("options with no overrides reads with the controller identity, overwrites nothing, runs outside the cluster and reads the clock at NOW", () => {
  const defaults = options();
  expect(defaults).toEqual({
    identity: IDENTITY,
    overwriteData: false,
    inCluster: false,
    env: {},
    now: expect.any(Function),
  });
  expect(defaults.now?.()).toEqual(NOW);
});

test("options applies the overrides it is given and keeps the other defaults", () => {
  expect(options({ inCluster: true, env: { KUBECONFIG: "/kube" } })).toEqual({
    identity: IDENTITY,
    overwriteData: false,
    inCluster: true,
    env: { KUBECONFIG: "/kube" },
    now: expect.any(Function),
  });
});

test("madeUpReader with no argument reads the default drill record on each call", async () => {
  const { reader, read } = madeUpReader();
  await expect(reader.read()).resolves.toEqual(drillRecord());
  expect(read).toHaveBeenCalledTimes(1);
});

test("madeUpReader given a record reads that record and no other", async () => {
  const record = drillRecord({ passed: false });
  const { reader, read } = madeUpReader(record);
  await expect(reader.read()).resolves.toEqual(record);
  expect(read).toHaveBeenCalledTimes(1);
});

test("madeUpReader given undefined still reads the default drill record, because undefined takes the default parameter", async () => {
  const { reader } = madeUpReader(undefined);
  await expect(reader.read()).resolves.toEqual(drillRecord());
});
