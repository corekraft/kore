import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { judgeDrillRecord } from "../security/index.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import {
  CIPHER,
  DOCUMENT,
  FACTS,
  IDENTITY,
  MANIFEST_KEY,
  NOW,
  OBJECT,
  OTHER_OPENBAO,
  READ,
  TARGET,
  drillRecord,
  madeUpReader,
  manifestOf,
  options,
  repository,
  scriptedAdmin,
  scriptedRunner,
} from "./restore-openbao-read.fixture.js";
import {
  openBaoDrillRecordReader,
  readOpenBaoRestore,
} from "./restore-openbao-read.js";

vi.mock("./backup-s3-admin.js", () => ({ s3ObjectAdmin: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

test("the read gives sops the identity named by --identity as SOPS_AGE_KEY_FILE when the environment has none", async () => {
  vi.stubEnv("SOPS_AGE_KEY_FILE", "");
  const { run, runner } = scriptedRunner();
  const { reader } = madeUpReader();
  scriptedAdmin({ keys: [OBJECT, MANIFEST_KEY] });
  await readOpenBaoRestore(
    repository(),
    runner,
    options({ identity: "/keys/flag-identity.txt" }),
    reader,
    judgeDrillRecord,
  );
  expect(run).toHaveBeenCalledWith(
    "sops",
    ["--decrypt", "--output-type", "json", DOCUMENT],
    {
      capture: true,
      env: expect.objectContaining({
        SOPS_AGE_KEY_FILE: "/keys/flag-identity.txt",
      }),
    },
  );
});

test("reads the newest snapshot through the controller read credential, checks the manifest before the drill record, and returns the facts", async () => {
  const older =
    "nonprod/kore-openbao/openbao/raft/2026-12-19T04-05-06Z.snap.age";
  const { runner, calls } = scriptedRunner();
  const { reader, read } = madeUpReader();
  const admin = scriptedAdmin({ keys: [older, OBJECT, MANIFEST_KEY] });
  expect(
    await readOpenBaoRestore(
      repository(),
      runner,
      options({ identity: undefined, env: { SOPS_AGE_KEY_FILE: IDENTITY } }),
      reader,
      judgeDrillRecord,
    ),
  ).toEqual(FACTS);
  expect(calls).toEqual([
    ["sops", "--decrypt", "--output-type", "json", DOCUMENT],
  ]);
  expect(s3ObjectAdmin).toHaveBeenCalledWith({
    target: TARGET,
    credentials: READ,
  });
  expect(admin.list).toHaveBeenCalledWith("nonprod/");
  expect(admin.get.mock.calls.map(([key]) => key)).toEqual([
    MANIFEST_KEY,
    OBJECT,
  ]);
  expect(read).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(FACTS)).not.toContain("SK-READ-SECRET");
  expect(JSON.stringify(FACTS)).not.toContain(IDENTITY);
});

test("readOpenBaoRestore passes the drill record and the read time to the judge it is given", async () => {
  const { runner } = scriptedRunner();
  const { reader } = madeUpReader();
  const judge = vi.fn(() => true);
  scriptedAdmin({ keys: [OBJECT, MANIFEST_KEY] });
  await readOpenBaoRestore(
    repository(),
    runner,
    options({ identity: undefined, env: { SOPS_AGE_KEY_FILE: IDENTITY } }),
    reader,
    judge,
  );
  expect(judge).toHaveBeenCalledWith(drillRecord(), NOW);
});

test("readOpenBaoRestore refuses a drill record that the judge it is given rejects", async () => {
  const { runner } = scriptedRunner();
  const { reader } = madeUpReader();
  scriptedAdmin({ keys: [OBJECT, MANIFEST_KEY] });
  await expect(
    readOpenBaoRestore(
      repository(),
      runner,
      options({ identity: undefined, env: { SOPS_AGE_KEY_FILE: IDENTITY } }),
      reader,
      () => false,
    ),
  ).rejects.toThrow(/shared drill record rule/);
});

test.each([
  [
    "no declared backup target",
    () => repository(false),
    options(),
    "no backup.target is declared for nonprod, so there is no OpenBao snapshot to restore; declare backup.target in the nonprod overlay",
  ],
  [
    "a run inside a cluster",
    () => repository(),
    options({ inCluster: true }),
    "kore data openbao-restore never runs from a job or a pod; run it from the controller's terminal, where the read credential is held",
  ],
  [
    "--overwrite-data",
    () => repository(),
    options({ overwriteData: true }),
    "kore data openbao-restore has no --overwrite-data path: it never replaces OpenBao data; drop --overwrite-data",
  ],
  [
    "no age identity",
    () => repository(),
    options({ identity: undefined, env: {} }),
    "restore needs your age identity: pass --identity <path to your age key file> or set SOPS_AGE_KEY_FILE; Kore passes the path to age and never reads the key",
  ],
  [
    "no seal key id",
    () => repository(true, null),
    options(),
    "the OpenBao seal key id is not set for nonprod: set current_key_id in the static seal block of a values file the OpenBao render reads for nonprod, and keep openbao-snapshots on",
  ],
] as const)(
  "refuses %s before reading the target or the drill record",
  async (_name, repo, opts, refusal) => {
    const { runner, calls } = scriptedRunner();
    const { reader, read } = madeUpReader();
    scriptedAdmin();
    await expect(
      readOpenBaoRestore(repo(), runner, opts, reader, judgeDrillRecord),
    ).rejects.toThrow(refusal);
    expect(calls).toEqual([]);
    expect(s3ObjectAdmin).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
  },
);

test.each([
  [
    "another environment in the manifest",
    { manifest: manifestOf({ environment: "local" }) },
    `the snapshot ${OBJECT} is from environment "local", not "nonprod"; nothing was decrypted. The command reads the newest snapshot under nonprod/, so check that the daily OpenBao snapshot job of nonprod writes to this target, then wait for a new snapshot and run the command again, or run it with --from <object key> to name an older snapshot of nonprod`,
  ],
  [
    "another seal key id",
    { manifest: manifestOf({ sealKeyId: "seal-two" }) },
    `the snapshot ${OBJECT} was taken under seal key id "seal-two", and this OpenBao holds "seal-one"; a restore works only with the same seal key, so nothing was decrypted. Check current_key_id in the static seal block of the OpenBao config for nonprod, then wait for the daily OpenBao snapshot job to write a new snapshot under that key id, and run the command again, or run it with --from <object key> to name an older snapshot taken under "seal-one"`,
  ],
  [
    "a digest mismatch",
    { stored: CIPHER.replace("abc", "abd") },
    `the stored object ${OBJECT} does not match its manifest (digest or size differs); nothing was decrypted. Check that the target holds the object the daily OpenBao snapshot job wrote, then wait for a new snapshot and run the command again, or run it with --from <object key> to name an older snapshot whose stored object matches its manifest`,
  ],
  [
    "a size mismatch",
    { stored: `${CIPHER}extra` },
    `the stored object ${OBJECT} does not match its manifest (digest or size differs); nothing was decrypted. Check that the target holds the object the daily OpenBao snapshot job wrote, then wait for a new snapshot and run the command again, or run it with --from <object key> to name an older snapshot whose stored object matches its manifest`,
  ],
  [
    "no OpenBao snapshot",
    { keys: [MANIFEST_KEY] },
    "the backup target holds no OpenBao snapshot for nonprod; the daily OpenBao snapshot job writes one under nonprod/<namespace>/<cluster>/raft/, so wait for its first run, or check that the job is on",
  ],
  [
    "snapshots of more than one OpenBao",
    { keys: [OBJECT, OTHER_OPENBAO] },
    "the backup target holds OpenBao snapshots of more than one OpenBao in nonprod (kore-openbao/openbao, other/other); this command restores the newest snapshot of one OpenBao, so ask the owner which OpenBao to restore",
  ],
] as const)(
  "refuses %s before reading the drill record",
  async (_name, world, refusal) => {
    const { runner } = scriptedRunner();
    const { reader, read } = madeUpReader();
    scriptedAdmin(world);
    await expect(
      readOpenBaoRestore(
        repository(),
        runner,
        options(),
        reader,
        judgeDrillRecord,
      ),
    ).rejects.toThrow(refusal);
    expect(read).not.toHaveBeenCalled();
  },
);

test("the real drill reader refuses with no drill recorder yet and names the live drill ticket", async () => {
  const { runner } = scriptedRunner();
  scriptedAdmin();
  await expect(
    readOpenBaoRestore(
      repository(),
      runner,
      options(),
      openBaoDrillRecordReader(),
      judgeDrillRecord,
    ),
  ).rejects.toThrow(
    /no drill recorder yet: .*Live drill: restore an OpenBao snapshot into a throwaway OpenBao and read a made-up value back.*https:\/\/github\.com\/corekraft\/kore\/issues\/9463/,
  );
});
