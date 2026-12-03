import { expect, test, vi } from "vitest";
import {
  buildLedgerManifest,
  type LedgerManifestInput,
} from "./backup-ledger-manifest.js";
import { sha256 } from "./export-manifest.js";

vi.mock("./export-manifest.js");

const CIPHERTEXT = "AGE-ENCRYPTED-LEDGER";
const INPUT: LedgerManifestInput = {
  environment: "vps",
  createdAt: "2026-11-23T04:05:06.000Z",
  file: "2026-11-23T04-05-06Z.jsonl.age",
  ciphertext: CIPHERTEXT,
  kind: "interim",
  recipients: ["age1vps", "age1recovery"],
};

test("the manifest names the copy's file, the digest and size of its ciphertext, its recipients and its target kind", () => {
  vi.mocked(sha256).mockReturnValue("digest-of-the-ciphertext");

  expect(buildLedgerManifest(INPUT)).toEqual({
    version: 1,
    environment: "vps",
    createdAt: "2026-11-23T04:05:06.000Z",
    contents: { kind: "stage-ledger", format: "jsonl" },
    artifact: {
      file: "2026-11-23T04-05-06Z.jsonl.age",
      sha256: "digest-of-the-ciphertext",
      bytes: Buffer.byteLength(CIPHERTEXT),
    },
    target: { kind: "interim" },
    recipients: ["age1vps", "age1recovery"],
  });
});

test("the digest is taken over the ciphertext the store receives, never over the plaintext ledger", () => {
  vi.mocked(sha256).mockReturnValue("digest-of-the-ciphertext");

  buildLedgerManifest(INPUT);

  expect(sha256).toHaveBeenCalledTimes(1);
  expect(sha256).toHaveBeenCalledWith(CIPHERTEXT);
});

test("the manifest holds no copy of the ciphertext or of the ledger text", () => {
  vi.mocked(sha256).mockReturnValue("digest-of-the-ciphertext");

  expect(JSON.stringify(buildLedgerManifest(INPUT))).not.toContain(CIPHERTEXT);
});
