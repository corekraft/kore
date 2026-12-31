import { beforeEach, expect, test, vi } from "vitest";
import { buildBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { backupObject, backupStamp } from "./backup-layout.js";
import { backupRecipients } from "./backup-recipients.js";
import { runBackup, type BackupDeps, type BackupJob } from "./backup-run.js";
import { SIGNATURE_SUFFIX, sha256 } from "./export-manifest.js";

vi.mock("./backup-layout.js");
vi.mock("./backup-manifest.js");
vi.mock("./backup-recipients.js");

const NOW = new Date("2026-11-23T04:05:06.000Z");
const RECIPIENTS = ["age1vps", "age1recovery"];
const OBJECT = "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age";
const MANIFEST = `${OBJECT}.manifest.json`;
const SIGNATURE = `${MANIFEST}${SIGNATURE_SUFFIX}`;
const HEADER = { postgresMajor: 17, dumpVersion: "18.1" };
const BUILT: BackupManifest = {
  version: 1,
  environment: "vps",
  createdAt: "2026-11-23T04:05:06.000Z",
  recipient: "age1vps,age1recovery",
  contents: {
    kind: "cnpg-database",
    namespace: "golden-path",
    cluster: "pg-main",
    database: "app",
    format: "pg_dump-plain",
  },
  artifact: {
    file: "2026-11-23T04-05-06Z.sql.age",
    sha256: "digest-of-the-ciphertext",
    bytes: 6,
  },
  target: { kind: "off-host" },
  recipients: RECIPIENTS,
  dump: { tool: "pg_dump", version: "18.1", postgresMajor: 17 },
};

const job: BackupJob = {
  environment: "vps",
  namespace: "golden-path",
  cluster: "pg-main",
  database: "app",
  kind: "off-host",
  canary: false,
  recipients: RECIPIENTS,
  now: NOW,
};

function deps(log: string[]): BackupDeps {
  return {
    dump: vi.fn(async (database: string) => {
      log.push(`dump:${database}`);
      return { plaintext: "PLAIN", header: HEADER };
    }),
    encrypt: vi.fn(async () => {
      log.push("encrypt");
      return "CIPHER";
    }),
    sign: vi.fn(async (manifest: string) => {
      log.push("sign");
      return {
        keyName: "backup-dump",
        keyVersion: 1,
        manifestSha256: sha256(manifest),
        signature: "c2ln",
      };
    }),
    store: {
      put: vi.fn(async (key: string) => {
        log.push(`put:${key}`);
      }),
      list: vi.fn(async () => []),
    },
  };
}

beforeEach(() => {
  vi.mocked(backupStamp).mockReturnValue("2026-11-23T04-05-06Z");
  vi.mocked(backupObject).mockReturnValue({
    object: OBJECT,
    file: "2026-11-23T04-05-06Z.sql.age",
    manifest: MANIFEST,
  });
  vi.mocked(backupRecipients).mockReturnValue(RECIPIENTS);
  vi.mocked(buildBackupManifest).mockReturnValue(BUILT);
});

test("a backup dumps, encrypts, stores the object, then its signature, then its manifest", async () => {
  const log: string[] = [];
  const outcome = await runBackup(deps(log), job);
  expect(log).toEqual([
    "dump:app",
    "encrypt",
    `put:${OBJECT}`,
    "sign",
    `put:${SIGNATURE}`,
    `put:${MANIFEST}`,
  ]);
  expect(outcome).toEqual({ object: OBJECT, manifest: MANIFEST });
});

test("only the ciphertext is ever stored, and the manifest is built from the stored bytes and the dump header", async () => {
  const collaborators = deps([]);
  await runBackup(collaborators, job);
  const manifestText = `${JSON.stringify(BUILT, null, 2)}\n`;
  const signature = {
    keyName: "backup-dump",
    keyVersion: 1,
    manifestSha256: sha256(manifestText),
    signature: "c2ln",
  };
  expect(collaborators.store.put).toHaveBeenNthCalledWith(
    1,
    OBJECT,
    Buffer.from("CIPHER"),
    "application/octet-stream",
  );
  expect(collaborators.sign).toHaveBeenCalledWith(manifestText);
  expect(collaborators.store.put).toHaveBeenNthCalledWith(
    2,
    SIGNATURE,
    Buffer.from(`${JSON.stringify(signature, null, 2)}\n`),
    "application/json",
  );
  expect(collaborators.store.put).toHaveBeenNthCalledWith(
    3,
    MANIFEST,
    Buffer.from(manifestText),
    "application/json",
  );
  expect(buildBackupManifest).toHaveBeenCalledWith(
    expect.objectContaining({
      environment: "vps",
      createdAt: "2026-11-23T04:05:06.000Z",
      file: "2026-11-23T04-05-06Z.sql.age",
      ciphertext: "CIPHER",
      kind: "off-host",
      recipients: RECIPIENTS,
      header: HEADER,
    }),
  );
});

test("a failed signing leaves the dump in the store, writes no signature and no manifest, records no freshness, and names the reason", async () => {
  const log: string[] = [];
  const record = vi.fn(async () => {
    log.push("record");
  });
  const collaborators = { ...deps(log), record };
  vi.mocked(collaborators.sign).mockRejectedValue(
    new Error("transit signing refused: key backup-dump is sealed"),
  );
  await expect(runBackup(collaborators, job)).rejects.toThrow(
    "transit signing refused: key backup-dump is sealed",
  );
  expect(log).toEqual(["dump:app", "encrypt", `put:${OBJECT}`]);
  expect(
    vi.mocked(collaborators.store.put).mock.calls.map(([key]) => key),
  ).toEqual([OBJECT]);
  expect(record).not.toHaveBeenCalled();
});

test("a signer whose manifestSha256 does not match the manifest text is refused, and no signature, manifest or freshness is stored", async () => {
  const log: string[] = [];
  const record = vi.fn(async () => {
    log.push("record");
  });
  const collaborators = { ...deps(log), record };
  vi.mocked(collaborators.sign).mockResolvedValue({
    keyName: "backup-dump",
    keyVersion: 1,
    manifestSha256: sha256("another manifest"),
    signature: "c2ln",
  });
  await expect(runBackup(collaborators, job)).rejects.toThrow(
    "the signer returned manifestSha256",
  );
  expect(log).toEqual(["dump:app", "encrypt", `put:${OBJECT}`]);
  expect(
    vi.mocked(collaborators.store.put).mock.calls.map(([key]) => key),
  ).toEqual([OBJECT]);
  expect(record).not.toHaveBeenCalled();
});

test("the dump is put before the signature and the signature before the manifest", async () => {
  const putKeys: string[] = [];
  const collaborators = deps([]);
  vi.mocked(collaborators.store.put).mockImplementation(async (key) => {
    putKeys.push(key);
  });
  await runBackup(collaborators, job);
  expect(putKeys).toEqual([OBJECT, SIGNATURE, MANIFEST]);
});
