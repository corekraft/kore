import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  controllerCredentials,
  errorText,
} from "./backup-controller-credentials.js";
import { parseBackupManifest, type BackupManifest } from "./backup-manifest.js";
import { s3ObjectAdmin } from "./backup-s3-admin.js";
import { SIGNATURE_SUFFIX } from "./export-manifest.js";
import {
  assertManifestDescribes,
  type CheckedRestore,
} from "./restore-target-checks.js";
import { pullBackup } from "./restore-target-pull.js";

vi.mock("./backup-controller-credentials.js", () => ({
  controllerCredentials: vi.fn(),
  errorText: vi.fn(),
}));
vi.mock("./backup-manifest.js", () => ({ parseBackupManifest: vi.fn() }));
vi.mock("./backup-s3-admin.js", () => ({ s3ObjectAdmin: vi.fn() }));
vi.mock("./restore-target-checks.js", () => ({
  assertManifestDescribes: vi.fn(),
}));

const OBJECT = "vps/golden-path/pg-main/app/2026-11-23T04-05-06Z.sql.age";
const MANIFEST_KEY = `${OBJECT}.manifest.json`;
const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
const SIGNATURE = '{"keyName":"backup-vps"}';
const READ = { accessKeyId: "AK-READ", secretAccessKey: "SK-READ" };
const TARGET = {
  endpoint: "https://s3.example.com",
  bucket: "backups",
  region: "eu-west-1",
  pathStyle: true,
  kind: "interim",
  credentials: { secret: "backup-write" },
};
const MANIFEST = { version: 1 } as unknown as BackupManifest;
const PARSED = {
  environment: "vps",
  namespace: "golden-path",
  cluster: "pg-main",
  database: "app",
  file: "2026-11-23T04-05-06Z.sql.age",
  object: OBJECT,
  manifest: MANIFEST_KEY,
};
const CHECKED = {
  object: PARSED,
  identity: "/keys/controller.txt",
  target: TARGET,
} as unknown as CheckedRestore;
const REPOSITORY = {
  root: "/repo",
  environment: { name: "vps" },
} as unknown as Repository;
const RUNNER = { run: vi.fn() } as unknown as Runner;

function target(reads: string[], listed: string[] = []) {
  const get = vi.fn(async (key: string) => {
    reads.push(key);
    if (key.endsWith(SIGNATURE_SUFFIX)) {
      return SIGNATURE;
    }
    return key === MANIFEST_KEY ? "manifest-text" : CIPHER;
  });
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    get,
    list: vi.fn(async () => listed),
    remove: vi.fn(),
  });
  return get;
}

test("the read credential is the target's read secret, and the manifest is read before the object", async () => {
  const reads: string[] = [];
  vi.mocked(controllerCredentials).mockResolvedValue(READ);
  vi.mocked(parseBackupManifest).mockReturnValue(MANIFEST);
  target(reads);

  expect(await pullBackup(REPOSITORY, RUNNER, CHECKED)).toEqual({
    manifest: MANIFEST,
    signed: { key: MANIFEST_KEY, bytes: "manifest-text", signature: undefined },
    ciphertext: CIPHER,
  });
  expect(controllerCredentials).toHaveBeenCalledWith(
    RUNNER,
    "/repo",
    "vps",
    "backup-write-read",
    { rerun: "kore data restore" },
  );
  expect(s3ObjectAdmin).toHaveBeenCalledWith({
    target: TARGET,
    credentials: READ,
  });
  expect(reads).toEqual([MANIFEST_KEY, OBJECT]);
  expect(parseBackupManifest).toHaveBeenCalledWith(
    expect.any(String),
    MANIFEST_KEY,
  );
  expect(assertManifestDescribes).toHaveBeenCalledWith(MANIFEST, PARSED);
});

test("a fetch that cannot reach the target names the endpoint and the network to check, and reads nothing further", async () => {
  const reads: string[] = [];
  vi.mocked(controllerCredentials).mockResolvedValue(READ);
  vi.mocked(errorText).mockReturnValue("fetch failed");
  const get = vi.fn(async (key: string) => {
    reads.push(key);
    throw new Error("fetch failed");
  });
  vi.mocked(s3ObjectAdmin).mockReturnValue({
    get,
    list: vi.fn(),
    remove: vi.fn(),
  });

  await expect(pullBackup(REPOSITORY, RUNNER, CHECKED)).rejects.toThrow(
    "fetch failed; check backup.target.endpoint and the network, then rerun kore data restore",
  );
  expect(reads).toEqual([MANIFEST_KEY]);
});

test("a manifest that is not a backup manifest stops the pull before the object is fetched", async () => {
  const reads: string[] = [];
  vi.mocked(controllerCredentials).mockResolvedValue(READ);
  vi.mocked(parseBackupManifest).mockImplementation(() => {
    throw new Error(
      `the manifest at ${MANIFEST_KEY} is missing or is not a backup manifest; nothing was decrypted`,
    );
  });
  target(reads);

  await expect(pullBackup(REPOSITORY, RUNNER, CHECKED)).rejects.toThrow(
    `the manifest at ${MANIFEST_KEY} is missing or is not a backup manifest`,
  );
  expect(reads).toEqual([MANIFEST_KEY]);
});

test("a manifest that describes another object stops the pull before the object is fetched", async () => {
  const reads: string[] = [];
  vi.mocked(controllerCredentials).mockResolvedValue(READ);
  vi.mocked(parseBackupManifest).mockReturnValue(MANIFEST);
  vi.mocked(assertManifestDescribes).mockImplementationOnce(() => {
    throw new Error(
      `the manifest at ${MANIFEST_KEY} does not describe ${OBJECT}; nothing was decrypted`,
    );
  });
  target(reads);

  await expect(pullBackup(REPOSITORY, RUNNER, CHECKED)).rejects.toThrow(
    "does not describe",
  );
  expect(reads).toEqual([MANIFEST_KEY]);
});

test("a signature file beside the manifest is read and carried with the manifest bytes", async () => {
  const reads: string[] = [];
  vi.mocked(controllerCredentials).mockResolvedValue(READ);
  vi.mocked(parseBackupManifest).mockReturnValue(MANIFEST);
  target(reads, [`${MANIFEST_KEY}${SIGNATURE_SUFFIX}`]);

  expect(await pullBackup(REPOSITORY, RUNNER, CHECKED)).toEqual({
    manifest: MANIFEST,
    signed: {
      key: MANIFEST_KEY,
      bytes: "manifest-text",
      signature: SIGNATURE,
    },
    ciphertext: CIPHER,
  });
  expect(reads).toEqual([
    MANIFEST_KEY,
    `${MANIFEST_KEY}${SIGNATURE_SUFFIX}`,
    OBJECT,
  ]);
});
