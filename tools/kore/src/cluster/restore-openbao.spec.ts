import { expect, test, vi } from "vitest";
import { buildBackupManifest } from "./backup-manifest.js";
import { sha256 } from "./export-manifest.js";
import {
  buildOpenBaoSnapshotManifest,
  OpenBaoRefusedError,
  type OpenBaoSnapshotManifest,
} from "./backup-openbao-manifest.js";
import {
  checkOpenBaoSnapshot,
  decryptOpenBaoSnapshot,
  type OpenBaoSnapshotExpectation,
  type OpenBaoSnapshotObject,
} from "./restore-openbao.js";

const VPS = `age1${"q".repeat(58)}`;
const SEAL_KEY_ID = ["seal", "one"].join("-");
const OTHER_SEAL_KEY_ID = ["seal", "two"].join("-");
const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
const PLAIN = Buffer.from([0, 1, 2, 254, 255, 10, 13]);
const OBJECT = "vps/kore-openbao/openbao/raft/2026-12-27T04-05-06Z.snap.age";
const EXPECTED: OpenBaoSnapshotExpectation = {
  environment: "vps",
  sealKeyId: SEAL_KEY_ID,
};

function manifestOf(): OpenBaoSnapshotManifest {
  return buildOpenBaoSnapshotManifest({
    environment: "vps",
    createdAt: "2026-12-27T04:05:06.000Z",
    namespace: "kore-openbao",
    cluster: "openbao",
    file: "2026-12-27T04-05-06Z.snap.age",
    ciphertext: CIPHER,
    kind: "off-host",
    recipients: [VPS],
    dumpVersion: "2.5.0",
    sealKeyId: SEAL_KEY_ID,
  });
}

function snapshotWith(
  manifest: unknown = manifestOf(),
  stored: Buffer = Buffer.from(CIPHER),
): OpenBaoSnapshotObject {
  return { object: OBJECT, stored, manifest: JSON.stringify(manifest) };
}

function edit(
  manifest: OpenBaoSnapshotManifest,
  change: (value: Record<string, unknown>) => void,
): Record<string, unknown> {
  const value = JSON.parse(JSON.stringify(manifest)) as Record<string, unknown>;
  change(value);
  return value;
}

test("a snapshot whose manifest does not parse is refused before decryption", async () => {
  const decrypt = vi.fn();
  const snapshot = { ...snapshotWith(), manifest: "{not json" };
  await expect(
    decryptOpenBaoSnapshot(snapshot, EXPECTED, decrypt),
  ).rejects.toThrow(OpenBaoRefusedError);
  expect(decrypt).not.toHaveBeenCalled();
});

test("a database manifest is refused before decryption, as a database backup", async () => {
  const decrypt = vi.fn();
  const database = buildBackupManifest({
    environment: "vps",
    createdAt: "2026-12-27T04:05:06.000Z",
    namespace: "kore-openbao",
    cluster: "openbao",
    database: "raft",
    file: "2026-12-27T04-05-06Z.snap.age",
    ciphertext: CIPHER,
    kind: "off-host",
    recipients: [VPS],
    header: { postgresMajor: 17, dumpVersion: "18.1" },
  });
  await expect(
    decryptOpenBaoSnapshot(snapshotWith(database), EXPECTED, decrypt),
  ).rejects.toThrow(/is a database backup/);
  expect(decrypt).not.toHaveBeenCalled();
});

test("a manifest of another kind of contents is refused before decryption", async () => {
  const decrypt = vi.fn();
  const other = edit(manifestOf(), (value) => {
    value["contents"] = {
      ...(value["contents"] as object),
      kind: "stage-ledger",
    };
  });
  await expect(
    decryptOpenBaoSnapshot(snapshotWith(other), EXPECTED, decrypt),
  ).rejects.toThrow(/not an OpenBao raft snapshot/);
  expect(decrypt).not.toHaveBeenCalled();
});

test("a snapshot of another environment is refused before decryption", async () => {
  const decrypt = vi.fn();
  await expect(
    decryptOpenBaoSnapshot(
      snapshotWith(),
      { ...EXPECTED, environment: "nonprod" },
      decrypt,
    ),
  ).rejects.toThrow(/from environment "vps", not "nonprod"/);
  expect(decrypt).not.toHaveBeenCalled();
});

test("a stored object whose digest differs from its manifest is refused before decryption", async () => {
  const decrypt = vi.fn();
  const altered = Buffer.from(CIPHER.replace("abc", "abd"));
  expect(altered.byteLength).toBe(Buffer.byteLength(CIPHER));
  await expect(
    decryptOpenBaoSnapshot(
      snapshotWith(manifestOf(), altered),
      EXPECTED,
      decrypt,
    ),
  ).rejects.toThrow(/digest or size differs/);
  expect(decrypt).not.toHaveBeenCalled();
});

test("a stored object whose size differs from its manifest is refused before decryption", async () => {
  const decrypt = vi.fn();
  const longer = Buffer.from(`${CIPHER}extra`);
  await expect(
    decryptOpenBaoSnapshot(
      snapshotWith(manifestOf(), longer),
      EXPECTED,
      decrypt,
    ),
  ).rejects.toThrow(/digest or size differs/);
  expect(decrypt).not.toHaveBeenCalled();
});

test("a snapshot taken under another seal key id is refused before decryption", async () => {
  const decrypt = vi.fn();
  await expect(
    decryptOpenBaoSnapshot(
      snapshotWith(),
      { ...EXPECTED, sealKeyId: OTHER_SEAL_KEY_ID },
      decrypt,
    ),
  ).rejects.toThrow(/seal key id/);
  expect(decrypt).not.toHaveBeenCalled();
});

test("a snapshot that passes the check returns its object name and artifact digest", () => {
  expect(checkOpenBaoSnapshot(snapshotWith(), EXPECTED)).toEqual({
    object: OBJECT,
    sha256: sha256(CIPHER),
  });
});

test.each([
  ["an environment", snapshotWith(), { ...EXPECTED, environment: "nonprod" }],
  [
    "a seal key id",
    snapshotWith(),
    { ...EXPECTED, sealKeyId: OTHER_SEAL_KEY_ID },
  ],
  [
    "a digest",
    snapshotWith(manifestOf(), Buffer.from(CIPHER.replace("abc", "abd"))),
    EXPECTED,
  ],
] as const)(
  "the refusal for %s names --from as the way to choose an older snapshot",
  (_name, snapshot, expected) => {
    expect(() => checkOpenBaoSnapshot(snapshot, expected)).toThrow(
      /run it with --from <object key> to name an older snapshot/,
    );
  },
);

test("the stored bytes of a snapshot that passes the check are decrypted, and their plaintext is returned", async () => {
  const decrypt = vi.fn(async () => PLAIN);
  const snapshot = snapshotWith();
  const restored = await decryptOpenBaoSnapshot(snapshot, EXPECTED, decrypt);
  expect(decrypt).toHaveBeenCalledTimes(1);
  expect(decrypt).toHaveBeenCalledWith(snapshot.stored);
  expect(restored).toEqual({
    object: OBJECT,
    sha256: sha256(CIPHER),
    plaintext: PLAIN,
  });
});
