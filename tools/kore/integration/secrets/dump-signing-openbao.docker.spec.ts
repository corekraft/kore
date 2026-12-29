import { mkdir, readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import {
  call,
  dumpDigest,
  exportKey,
  key,
  mount,
  otherDigest,
  policyFile,
  publicKeyOf,
  rootToken,
  scratchRoot,
  seedStore,
  signatureOf,
  signDigest,
  startBao,
  stopBao,
  verifies,
  type ScratchBao,
} from "./dump-signing-openbao-support.js";

describe.runIf(process.env["KORE_CHECK_DUMP_SIGNING_OPENBAO"] === "1")(
  "the dump signing key against a scratch OpenBao of the pinned image, with the stack's real policy",
  () => {
    let bao: ScratchBao | undefined;
    let jobToken = "";
    let otherToken = "";

    beforeAll(async () => {
      await mkdir(scratchRoot, { recursive: true });
      bao = await startBao();
      const seeded = await seedStore(
        bao.address,
        await readFile(policyFile, "utf8"),
      );
      jobToken = seeded.jobToken;
      otherToken = seeded.otherToken;
    }, 240_000);

    afterAll(async () => {
      if (bao !== undefined) {
        await stopBao(bao.id);
      }
    });

    test("the job identity signs a prehashed SHA-256 digest, and the public key verifies that signature and no other digest", async () => {
      const server = requireBao(bao);
      const signed = await signDigest(server.address, jobToken, dumpDigest);
      expect(signed.status).toBe(200);
      const signature = signatureOf(signed);
      expect(signature.startsWith("vault:v1:")).toBe(true);
      const publicKey = await publicKeyOf(server.address);
      expect(await verifies(publicKey, signature, dumpDigest)).toBe(true);
      expect(await verifies(publicKey, signature, otherDigest)).toBe(false);
    });

    test("the store refuses a signature from another identity, with permission denied", async () => {
      const refused = await signDigest(
        requireBao(bao).address,
        otherToken,
        dumpDigest,
      );
      expect(refused.status).toBe(403);
      expect(refused.body).toContain("permission denied");
    });

    test("the store refuses an export of the private key, from the job identity and from the root token", async () => {
      const server = requireBao(bao);
      expect((await exportKey(server.address, jobToken)).status).toBe(403);
      const rootExport = await exportKey(server.address, rootToken);
      expect(rootExport.status).toBeGreaterThanOrEqual(400);
      expect(rootExport.body).not.toContain("PRIVATE KEY");
    });

    test("the job identity refuses a rotation and a deletion of the key", async () => {
      const server = requireBao(bao);
      const rotated = await call(server.address, {
        method: "POST",
        path: `${mount}/keys/${key}/rotate`,
        token: jobToken,
      });
      expect(rotated.status).toBe(403);
      const deleted = await call(server.address, {
        method: "DELETE",
        path: `${mount}/keys/${key}`,
        token: jobToken,
      });
      expect(deleted.status).toBe(403);
    });
  },
);

function requireBao(bao: ScratchBao | undefined): ScratchBao {
  if (bao === undefined) {
    throw new Error(
      "The scratch OpenBao did not start, so no test can reach it. Read the error of beforeAll, then retry.",
    );
  }
  return bao;
}
