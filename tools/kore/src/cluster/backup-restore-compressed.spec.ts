import { expect, test, vi } from "vitest";
import {
  decryptCompressedBackup,
  DecryptRefusedError,
} from "./backup-restore.js";
import { gunzipDump } from "./compress-dump.js";
import { SIGNATURE_SUFFIX } from "./export-manifest.js";
import {
  CIPHER,
  gzipManifest,
  MANIFEST_KEY,
  manifest,
  PLAIN,
  refusalOf,
  REQUEST,
  signedBy,
} from "./backup-restore.fixtures.js";

vi.mock("./compress-dump.js");

test("the byte path decrypts a signed gzip backup and returns the gunzipped text", async () => {
  const stored = Buffer.from("ciphertext of a gzip dump");
  const fromAge = Buffer.from("gzip bytes from age");
  const decryptBytes = vi.fn(async () => fromAge);
  vi.mocked(gunzipDump).mockReturnValue(PLAIN);

  await expect(
    decryptCompressedBackup(
      signedBy(gzipManifest(stored)),
      REQUEST,
      17,
      stored,
      decryptBytes,
    ),
  ).resolves.toBe(PLAIN);
  expect(decryptBytes).toHaveBeenCalledWith(stored);
  expect(gunzipDump).toHaveBeenCalledWith(fromAge);
});

test("the byte path refuses a gzip backup whose signature file is missing before any byte decrypt", async () => {
  const stored = Buffer.from("ciphertext of a gzip dump");
  const decryptBytes = vi.fn(async () => Buffer.from("gzip bytes"));
  const refusal = await refusalOf(
    decryptCompressedBackup(
      { ...signedBy(gzipManifest(stored)), signature: undefined },
      REQUEST,
      17,
      stored,
      decryptBytes,
    ),
  );
  expect(refusal).toBeInstanceOf(DecryptRefusedError);
  expect(refusal).toHaveProperty(
    "message",
    expect.stringContaining(
      `the signature file ${MANIFEST_KEY}${SIGNATURE_SUFFIX} is missing`,
    ),
  );
  expect(decryptBytes).not.toHaveBeenCalled();
});

test("the byte path refuses a plain backup, which has no gzip stream to read", async () => {
  const stored = Buffer.from(CIPHER);
  const decryptBytes = vi.fn(async () => Buffer.from("gzip bytes"));
  const refusal = await refusalOf(
    decryptCompressedBackup(
      signedBy(manifest(17)),
      REQUEST,
      17,
      stored,
      decryptBytes,
    ),
  );
  expect(refusal).toEqual(
    new DecryptRefusedError(
      "this backup is not gzip-compressed, so it has no gzip stream to read; use the plain restore path, and nothing was decrypted",
    ),
  );
  expect(decryptBytes).not.toHaveBeenCalled();
});

test("a refusal from the gzip reader reaches the caller unchanged, so the restore stops with its reason", async () => {
  const stored = Buffer.from("ciphertext of a gzip dump");
  const decryptBytes = vi.fn(async () => Buffer.from("not gzip"));
  vi.mocked(gunzipDump).mockImplementation(() => {
    throw new Error("the stored bytes are not a gzip stream or is damaged");
  });
  await expect(
    decryptCompressedBackup(
      signedBy(gzipManifest(stored)),
      REQUEST,
      17,
      stored,
      decryptBytes,
    ),
  ).rejects.toThrow("not a gzip stream or is damaged");
});
