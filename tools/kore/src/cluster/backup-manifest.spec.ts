import { beforeEach, expect, test, vi } from "vitest";
import { buildBackupManifest, parseBackupManifest } from "./backup-manifest.js";
import { sha256 } from "./export-manifest.js";

vi.mock("./export-manifest.js");

const VPS = `age1${"q".repeat(58)}`;
const RECOVERY = `age1${"r".repeat(58)}`;
const CIPHER = "-----BEGIN AGE ENCRYPTED FILE-----\nabc\n";

const input = {
  environment: "vps",
  createdAt: "2026-11-23T04:05:06.000Z",
  namespace: "golden-path",
  cluster: "pg-main",
  database: "app",
  file: "2026-11-23T04-05-06Z.sql.age",
  ciphertext: CIPHER,
  kind: "off-host" as const,
  recipients: [VPS, RECOVERY],
  header: { postgresMajor: 17, dumpVersion: "18.1" },
};

beforeEach(() => {
  vi.mocked(sha256).mockReturnValue("digest-of-the-ciphertext");
});

test("the manifest extends the export manifest with the target kind, recipients, dump tool and PostgreSQL major", () => {
  expect(buildBackupManifest(input)).toEqual({
    version: 1,
    environment: "vps",
    createdAt: "2026-11-23T04:05:06.000Z",
    recipient: `${VPS},${RECOVERY}`,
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
    recipients: [VPS, RECOVERY],
    dump: { tool: "pg_dump", version: "18.1", postgresMajor: 17 },
  });
});

test("the digest is of the ciphertext, never of the plaintext dump, so a manifest verifies the stored object", () => {
  buildBackupManifest(input);
  expect(sha256).toHaveBeenCalledWith(CIPHER);
  expect(sha256).toHaveBeenCalledTimes(1);
});

test("a stored manifest parses back into the backup manifest it was built from", () => {
  const manifest = buildBackupManifest(input);
  expect(
    parseBackupManifest(JSON.stringify(manifest), "vps/app/manifest.json"),
  ).toEqual(manifest);
});

test("text that is not a complete backup manifest is refused, so nothing is decrypted from it", () => {
  const complete = buildBackupManifest(input);
  const refused = [
    "not json",
    JSON.stringify({ version: 1 }),
    JSON.stringify({
      ...complete,
      dump: { ...complete.dump, postgresMajor: "17" },
    }),
    JSON.stringify({ ...complete, target: { kind: "elsewhere" } }),
  ];
  for (const text of refused) {
    expect(() => parseBackupManifest(text, "vps/app/manifest.json")).toThrow(
      "the manifest at vps/app/manifest.json is missing or is not a backup manifest; nothing was decrypted. Pick another backup, or check that the backup job wrote a complete manifest beside its object",
    );
  }
});

test("a manifest with no compression field is a plain backup, as every backup written so far is", () => {
  const manifest = parseBackupManifest(
    JSON.stringify(buildBackupManifest(input)),
    "vps/pg-main/backup.json",
  );
  expect(manifest.compression).toBeUndefined();
});

test("a manifest that names gzip parses with compression gzip", () => {
  const text = JSON.stringify({
    ...buildBackupManifest(input),
    compression: "gzip",
  });
  expect(parseBackupManifest(text, "vps/pg-main/backup.json").compression).toBe(
    "gzip",
  );
});

test("a manifest that names a compression this tool cannot read is refused, and the error names that value", () => {
  const text = JSON.stringify({
    ...buildBackupManifest(input),
    compression: "zstd",
  });
  expect(() => parseBackupManifest(text, "vps/pg-main/backup.json")).toThrow(
    /compression "zstd" that this tool cannot read.*nothing was decrypted/,
  );
});
