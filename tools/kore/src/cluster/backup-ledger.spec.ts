import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  stageLedgerCopy,
  type StageLedgerCopyOptions,
} from "./backup-ledger.js";
import {
  buildLedgerManifest,
  type LedgerManifest,
} from "./backup-ledger-manifest.js";
import { backupStamp, ledgerObject } from "./backup-layout.js";
import { backupRecipients } from "./backup-recipients.js";
import { ObjectDeniedError } from "./backup-s3-admin.js";
import { ObjectExistsError, type ObjectStore } from "./backup-s3.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("./backup-layout.js");
vi.mock("./backup-recipients.js");
vi.mock("./backup-ledger-manifest.js");

const NOW = new Date("2026-11-23T04:05:06.000Z");
const STAMP = "2026-11-23T04-05-06Z";
const LEDGER =
  '{"kind":"platform.rolled-out"}\n{"kind":"orchestrate.tick-plan"}\n';
const CIPHERTEXT = "AGE-ENCRYPTED-LEDGER";
const RECIPIENTS = ["age1vps", "age1recovery"];
const OBJECT = `vps/stage-ledger/${STAMP}.jsonl.age`;
const MANIFEST = `${OBJECT}.manifest.json`;
const MANIFEST_RECORD: LedgerManifest = {
  version: 1,
  environment: "vps",
  createdAt: NOW.toISOString(),
  contents: { kind: "stage-ledger", format: "jsonl" },
  artifact: { file: `${STAMP}.jsonl.age`, sha256: "digest", bytes: 19 },
  target: { kind: "interim" },
  recipients: RECIPIENTS,
};

function copyFor(
  log: string[],
  list: StageLedgerCopyOptions["list"] = vi.fn(async () => []),
) {
  const store = {
    put: vi.fn<ObjectStore["put"]>(async (key) => {
      log.push(`put:${key}`);
    }),
    list: vi.fn<ObjectStore["list"]>(async () => []),
  };
  const encrypt = vi.fn<StageLedgerCopyOptions["encrypt"]>(async () => {
    log.push("encrypt");
    return CIPHERTEXT;
  });
  const copy = stageLedgerCopy({
    environment: { name: "vps", features: { "ledger-offsite-copy": true } },
    recipients: RECIPIENTS,
    kind: "interim",
    bucket: "backups",
    store,
    list,
    encrypt,
    now: () => NOW,
  });
  return { copy, store, encrypt };
}

function listedCopy(stamp: string): string[] {
  const object = `vps/stage-ledger/${stamp}.jsonl.age`;
  return [object, `${object}.manifest.json`];
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(backupStamp).mockReturnValue(STAMP);
  vi.mocked(ledgerObject).mockReturnValue({
    object: OBJECT,
    file: `${STAMP}.jsonl.age`,
    manifest: MANIFEST,
  });
  vi.mocked(backupRecipients).mockReturnValue(RECIPIENTS);
  vi.mocked(buildLedgerManifest).mockReturnValue(MANIFEST_RECORD);
});

test("a copy is refused while ledger-offsite-copy is off, naming the flag and the environment, and encrypts and stores nothing", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { copy, store, encrypt } = copyFor([]);

  await expect(copy.copy(LEDGER)).rejects.toThrow(
    "ledger-offsite-copy is off in vps; the stage ledger copy runs only where that flag is on, so nothing was encrypted or written; the flag turns on only through harness flag activate, after its live-run outcome is recorded (ADR 0155)",
  );
  expect(featureEnabled).toHaveBeenCalledWith(
    { name: "vps", features: { "ledger-offsite-copy": true } },
    "ledger-offsite-copy",
  );
  expect(encrypt).not.toHaveBeenCalled();
  expect(store.put).not.toHaveBeenCalled();
});

test("the ledger is encrypted to the backup recipients, checked the way a database backup checks them", async () => {
  const { copy, encrypt } = copyFor([]);

  await copy.copy(LEDGER);

  expect(backupRecipients).toHaveBeenCalledWith({
    canary: false,
    recipients: RECIPIENTS,
  });
  expect(encrypt).toHaveBeenCalledTimes(1);
  expect(encrypt).toHaveBeenCalledWith(RECIPIENTS, LEDGER);
});

test("a recipient the backup rule refuses is refused before anything is encrypted or stored", async () => {
  vi.mocked(backupRecipients).mockImplementation(() => {
    throw new Error("the recipient age1... is still the placeholder");
  });
  const { copy, store, encrypt } = copyFor([]);

  await expect(copy.copy(LEDGER)).rejects.toThrow("still the placeholder");
  expect(encrypt).not.toHaveBeenCalled();
  expect(store.put).not.toHaveBeenCalled();
});

test("the ciphertext is stored under the ledger object, and the plaintext never reaches the store", async () => {
  const { copy, store } = copyFor([]);

  await copy.copy(LEDGER);

  expect(ledgerObject).toHaveBeenCalledWith("vps", STAMP);
  expect(store.put).toHaveBeenNthCalledWith(
    1,
    OBJECT,
    Buffer.from(CIPHERTEXT),
    "application/octet-stream",
  );
  for (const [, body] of store.put.mock.calls) {
    expect(Buffer.from(body).toString()).not.toContain("platform.rolled-out");
  }
});

test("the manifest is stored only after the object, beside it, and describes the ciphertext it was built from", async () => {
  const log: string[] = [];
  const { copy, store } = copyFor(log);

  await copy.copy(LEDGER);

  expect(log).toEqual(["encrypt", `put:${OBJECT}`, `put:${MANIFEST}`]);
  expect(buildLedgerManifest).toHaveBeenCalledWith({
    environment: "vps",
    createdAt: NOW.toISOString(),
    file: `${STAMP}.jsonl.age`,
    ciphertext: CIPHERTEXT,
    kind: "interim",
    recipients: RECIPIENTS,
  });
  expect(store.put).toHaveBeenNthCalledWith(
    2,
    MANIFEST,
    Buffer.from(`${JSON.stringify(MANIFEST_RECORD, null, 2)}\n`),
    "application/json",
  );
});

test("a copy the store refuses as already present fails, and no manifest is written for it", async () => {
  const { copy, store } = copyFor([]);
  store.put.mockRejectedValueOnce(new ObjectExistsError(OBJECT, "backups"));

  await expect(copy.copy(LEDGER)).rejects.toBeInstanceOf(ObjectExistsError);
  expect(store.put).toHaveBeenCalledTimes(1);
  expect(store.put).not.toHaveBeenCalledWith(
    MANIFEST,
    expect.anything(),
    expect.anything(),
  );
});

test("the object name and the manifest's creation time come from the same instant the copy is taken", async () => {
  const { copy } = copyFor([]);

  await copy.copy(LEDGER);

  expect(backupStamp).toHaveBeenCalledWith(NOW);
  expect(buildLedgerManifest).toHaveBeenCalledWith(
    expect.objectContaining({ createdAt: NOW.toISOString() }),
  );
});

test("the copy lists the environment's stage ledger folder before anything is encrypted", async () => {
  const log: string[] = [];
  const list = vi.fn(async (prefix: string) => {
    log.push(`list:${prefix}`);
    return [];
  });
  const { copy } = copyFor(log, list);

  await copy.copy(LEDGER);

  expect(list).toHaveBeenCalledExactlyOnceWith("vps/stage-ledger/");
  expect(log.slice(0, 2)).toEqual(["list:vps/stage-ledger/", "encrypt"]);
});

test("a newest listed copy more than 48 hours old comes back as a warning, and the new copy is still stored", async () => {
  const { copy, store } = copyFor(
    [],
    vi.fn(async () => listedCopy("2026-11-20T04-05-06Z")),
  );

  const result = await copy.copy(LEDGER);

  expect(result.warning).toContain(
    "the newest listed stage ledger copy was made at 2026-11-20T04:05:06.000Z",
  );
  expect(store.put).toHaveBeenCalledTimes(2);
});

test("a newest listed copy within 48 hours comes back with no warning", async () => {
  const { copy } = copyFor(
    [],
    vi.fn(async () => listedCopy("2026-11-22T04-05-06Z")),
  );

  expect((await copy.copy(LEDGER)).warning).toBeUndefined();
});

test("a listing that fails stops the copy before anything is encrypted or stored", async () => {
  const { copy, store, encrypt } = copyFor(
    [],
    vi.fn(async () => {
      throw new Error(
        "listing vps/stage-ledger/ in backups failed with HTTP 403",
      );
    }),
  );

  await expect(copy.copy(LEDGER)).rejects.toThrow("HTTP 403");
  expect(encrypt).not.toHaveBeenCalled();
  expect(store.put).not.toHaveBeenCalled();
});

test("a listing the target denies comes back as a freshness-unknown warning, and the copy still goes on", async () => {
  const { copy, store } = copyFor(
    [],
    vi.fn(async () => {
      throw new ObjectDeniedError(
        "listing vps/stage-ledger/ from backups failed with HTTP 403: AccessDenied",
      );
    }),
  );

  const result = await copy.copy(LEDGER);

  expect(result.warning).toBe(
    "freshness unknown: the target denied the listing of vps/stage-ledger/ in backups, so this run cannot tell how old the newest listed stage ledger copy is; the copy goes on; check that the write credential may list backups",
  );
  expect(store.put).toHaveBeenCalledTimes(2);
});

test("with the literal flag ledger-offsite-copy set off in the environment, nothing is listed and nothing is stored", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const list = vi.fn(async () => []);
  const store = {
    put: vi.fn<ObjectStore["put"]>(async () => undefined),
    list: vi.fn<ObjectStore["list"]>(async () => []),
  };
  const copy = stageLedgerCopy({
    environment: { name: "vps", features: { "ledger-offsite-copy": false } },
    recipients: RECIPIENTS,
    kind: "interim",
    bucket: "backups",
    store,
    list,
    encrypt: vi.fn(async () => CIPHERTEXT),
    now: () => NOW,
  });

  await expect(copy.copy(LEDGER)).rejects.toThrow(
    "ledger-offsite-copy is off in vps",
  );
  expect(list).not.toHaveBeenCalled();
  expect(store.put).not.toHaveBeenCalled();
});
