import { expect, test } from "vitest";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";
import { proofSealKeyId } from "./secrets-api-proof-seal.live.js";

function filesReturning(text: string): ProofFiles {
  return {
    async write() {},
    async read() {
      return text;
    },
    async entries() {
      return [];
    },
    async removeFile() {},
    async removeDir() {},
  };
}

function layerWith(config: string): string {
  return JSON.stringify({ server: { ha: { raft: { config } } } });
}

const sealBlock = (keyId: string) =>
  `seal "static" {\n  current_key_id = "${keyId}"\n  current_key = "file:///openbao/seal/static-seal.key"\n}\n`;

test("reads the seal key id that the seal config names, for the server of the proof", async () => {
  const files = filesReturning(layerWith(sealBlock("made-up-local-seal-1")));
  expect(await proofSealKeyId(files, "/work/kore")).toBe(
    "made-up-local-seal-1",
  );
});

test("refuses a seal config that names no current_key_id, so the proof stops before its install", async () => {
  const files = filesReturning(layerWith("ui = false\n"));
  await expect(proofSealKeyId(files, "/work/kore")).rejects.toThrow(
    /current_key_id/,
  );
});
