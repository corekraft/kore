import { beforeEach, expect, test, vi } from "vitest";
import type { BackupManifest } from "./backup-manifest.js";
import {
  decryptBackup,
  decryptCompressedBackup,
  DecryptRefusedError,
} from "./backup-restore.js";
import { gunzipDump } from "./compress-dump.js";
import { sha256 } from "./export-manifest.js";

vi.mock("./export-manifest.js");
vi.mock("./compress-dump.js");

const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";
const PLAIN = "CREATE TABLE t (id int);\n";

function manifest(postgresMajor: number): BackupManifest {
  return {
    version: 1,
    environment: "vps",
    createdAt: "2026-11-23T04:05:06.000Z",
    recipient: "age1x",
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
      bytes: Buffer.byteLength(CIPHER),
    },
    target: { kind: "off-host" },
    recipients: ["age1x"],
    dump: { tool: "pg_dump", version: "18.1", postgresMajor },
  };
}

function gzipManifest(stored: Buffer): BackupManifest {
  return {
    ...manifest(17),
    artifact: {
      file: "2026-11-23T04-05-06Z.sql.age",
      sha256: "digest-of-the-ciphertext",
      bytes: stored.length,
    },
    compression: "gzip",
  };
}

beforeEach(() => {
  vi.mocked(sha256).mockReturnValue("digest-of-the-ciphertext");
});

test("a backup from the server's own PostgreSQL major is decrypted and its plaintext returned", async () => {
  const decrypt = vi.fn(async () => PLAIN);
  await expect(decryptBackup(manifest(17), 17, CIPHER, decrypt)).resolves.toBe(
    PLAIN,
  );
  expect(decrypt).toHaveBeenCalledWith(CIPHER);
});

test("a PostgreSQL major mismatch is reported before any decryption is attempted", async () => {
  const decrypt = vi.fn(async () => PLAIN);
  const refusal = await decryptBackup(manifest(17), 16, CIPHER, decrypt).then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(refusal).toBeInstanceOf(DecryptRefusedError);
  expect(refusal).toEqual(
    new DecryptRefusedError(
      "the backup was taken from PostgreSQL 17 and this server is 16; restore needs the same major, so nothing was decrypted",
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("an object whose digest no longer matches its manifest is refused before any decryption", async () => {
  vi.mocked(sha256).mockReturnValue("digest-of-something-else");
  const decrypt = vi.fn(async () => PLAIN);
  const refusal = await decryptBackup(manifest(17), 17, CIPHER, decrypt).then(
    () => undefined,
    (error: unknown) => error,
  );
  expect(refusal).toBeInstanceOf(DecryptRefusedError);
  expect(refusal).toEqual(
    new DecryptRefusedError(
      "the stored object does not match its manifest (digest or size differs); nothing was decrypted",
    ),
  );
  expect(decrypt).not.toHaveBeenCalled();
});

test("a gzip backup's decrypted bytes go to the gzip reader, and the text it returns is the plaintext", async () => {
  const stored = Buffer.from("ciphertext of a gzip dump");
  const fromAge = Buffer.from("gzip bytes from age");
  const decryptBytes = vi.fn(async () => fromAge);
  vi.mocked(gunzipDump).mockReturnValue(PLAIN);

  await expect(
    decryptCompressedBackup(gzipManifest(stored), 17, stored, decryptBytes),
  ).resolves.toBe(PLAIN);
  expect(decryptBytes).toHaveBeenCalledWith(stored);
  expect(gunzipDump).toHaveBeenCalledWith(fromAge);
});

test("the byte path refuses a plain backup, which has no gzip stream to read", async () => {
  const stored = Buffer.from(CIPHER);
  const decryptBytes = vi.fn(async () => Buffer.from("gzip bytes"));

  const refusal = await decryptCompressedBackup(
    manifest(17),
    17,
    stored,
    decryptBytes,
  ).then(
    () => undefined,
    (error: unknown) => error,
  );

  expect(refusal).toBeInstanceOf(DecryptRefusedError);
  expect(refusal).toEqual(
    new DecryptRefusedError(
      "this backup is not gzip-compressed, so it has no gzip stream to read; use the plain restore path, and nothing was decrypted",
    ),
  );
  expect(decryptBytes).not.toHaveBeenCalled();
});

test("the text path refuses a gzip backup, so a compressed object is never read as text", async () => {
  const stored = Buffer.from("ciphertext of a gzip dump");
  const decrypt = vi.fn(async () => PLAIN);

  const refusal = await decryptBackup(
    gzipManifest(stored),
    17,
    CIPHER,
    decrypt,
  ).then(
    () => undefined,
    (error: unknown) => error,
  );

  expect(refusal).toBeInstanceOf(DecryptRefusedError);
  expect(decrypt).not.toHaveBeenCalled();
});

test("a gzip object whose digest differs from its manifest is refused before any byte decrypt", async () => {
  const stored = Buffer.from("ciphertext of a gzip dump");
  vi.mocked(sha256).mockReturnValue("digest-of-something-else");
  const decryptBytes = vi.fn(async () => Buffer.from("gzip bytes"));

  const refusal = await decryptCompressedBackup(
    gzipManifest(stored),
    17,
    stored,
    decryptBytes,
  ).then(
    () => undefined,
    (error: unknown) => error,
  );

  expect(refusal).toBeInstanceOf(DecryptRefusedError);
  expect(decryptBytes).not.toHaveBeenCalled();
});

test("a refusal from the gzip reader reaches the caller unchanged, so the restore stops with its reason", async () => {
  const stored = Buffer.from("ciphertext of a gzip dump");
  const decryptBytes = vi.fn(async () => Buffer.from("not gzip"));
  vi.mocked(gunzipDump).mockImplementation(() => {
    throw new Error("the stored bytes are not a gzip stream or is damaged");
  });

  await expect(
    decryptCompressedBackup(gzipManifest(stored), 17, stored, decryptBytes),
  ).rejects.toThrow("not a gzip stream or is damaged");
});
