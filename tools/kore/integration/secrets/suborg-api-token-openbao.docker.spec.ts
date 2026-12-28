import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { CheckAndSetRefused, TOKEN_SERVICE } from "../../src/security/index.js";
import {
  otherValue,
  storeAt,
  startBao,
  stopBao,
  subkeysBody,
  tokenValue,
  type ScratchBao,
} from "./suborg-api-token-openbao-support.js";

const requestA = "0b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a";
const requestB = "5c1a9e3f-2b7d-4f60-8e2a-7d9c0b1f4a6e";
const path = `acme/${TOKEN_SERVICE}/billing-sync`;

describe.runIf(process.env["KORE_CHECK_SUBORG_TOKEN_OPENBAO"] === "1")(
  "the suborg API token store against a scratch OpenBao of the pinned image",
  () => {
    let bao: ScratchBao;

    beforeAll(async () => {
      bao = await startBao();
    }, 180_000);

    afterAll(async () => {
      if (bao !== undefined) {
        await stopBao(bao.id);
      }
    });

    test("writes a token under its request key, and the subkeys read returns key names with no value", async () => {
      const store = storeAt(bao.address);
      expect(
        await store.writeToken("acme", "billing-sync", tokenValue, requestA, 0),
      ).toEqual({ version: 1 });
      expect(await store.readTokenKeys("acme", "billing-sync")).toEqual({
        version: 1,
        keys: [`request-${requestA}`, "value"],
      });
      const raw = await subkeysBody(bao.address, path);
      expect(raw.status).toBe(200);
      expect(raw.body).toContain(`request-${requestA}`);
      expect(raw.body).not.toContain(tokenValue);
    });

    test("refuses a second write at the version it expects, with the real server's check-and-set refusal", async () => {
      const store = storeAt(bao.address);
      await expect(
        store.writeToken("acme", "billing-sync", otherValue, requestB, 0),
      ).rejects.toBeInstanceOf(CheckAndSetRefused);
      expect(await store.readTokenKeys("acme", "billing-sync")).toEqual({
        version: 1,
        keys: [`request-${requestA}`, "value"],
      });
    });

    test("lands a write at the version it reads as the next version, and its request key is kept with it", async () => {
      const store = storeAt(bao.address);
      expect(
        await store.writeToken("acme", "billing-sync", otherValue, requestB, 1),
      ).toEqual({ version: 2 });
      expect(await store.readTokenKeys("acme", "billing-sync")).toEqual({
        version: 2,
        keys: [`request-${requestB}`, "value"],
      });
      const raw = await subkeysBody(bao.address, path);
      expect(raw.body).not.toContain(otherValue);
      expect(raw.body).not.toContain(tokenValue);
    });

    test("reads a name that was never kept as nothing, not as an error", async () => {
      const store = storeAt(bao.address);
      expect(await store.readTokenKeys("acme", "never-kept")).toBeUndefined();
      expect(
        (await subkeysBody(bao.address, `acme/${TOKEN_SERVICE}/never-kept`))
          .status,
      ).toBe(404);
    });
  },
);
