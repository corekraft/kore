import { describe, expect, test, vi } from "vitest";
import type { StateFiles } from "./openbao-local-login-state.js";
import {
  openChainRecord,
  readChainRecord,
} from "./openbao-local-chain-record.js";

function memoryFiles(texts: Record<string, string> = {}): StateFiles & {
  texts: Map<string, string>;
} {
  const store = new Map(Object.entries(texts));
  return {
    texts: store,
    exists: async (path) => store.has(path),
    read: async (path) => store.get(path) ?? "",
    write: async (path, text) => {
      store.set(path, text);
    },
    makeDirectory: vi.fn(async () => undefined),
    remove: async (path) => {
      store.delete(path);
    },
  };
}

describe("openChainRecord: the version of the step list", () => {
  const path = "/repo/.kore/openbao-local-chain/record.json";
  const dir = "/repo/.kore/openbao-local-chain";

  test("writes the version of the step list with each record it saves", async () => {
    const files = memoryFiles();

    await openChainRecord(dir, files);

    expect(JSON.parse(files.texts.get(path) ?? "{}")).toMatchObject({
      version: 2,
    });
  });

  test("refuses a record with no version, names the version found, the version wanted and the way back, and changes it not", async () => {
    const old = JSON.stringify({ passed: ["install-and-login-then-open"] });
    const files = memoryFiles({ [path]: old });

    await expect(openChainRecord(dir, files)).rejects.toThrow(
      /version none.*version 2.*Way back: mise run secrets-local-chain-way-back/,
    );
    expect(files.texts.get(path)).toBe(old);
  });

  test("refuses a record of another version, and changes it not", async () => {
    const old = JSON.stringify({
      version: 1,
      passed: ["1-install-and-login-then-open"],
    });
    const files = memoryFiles({ [path]: old });

    await expect(openChainRecord(dir, files)).rejects.toThrow(
      /version 1.*version 2/,
    );
    expect(files.texts.get(path)).toBe(old);
  });

  test("an old record runs no step, and the refusal says the owner-main session clears it by hand, and that the tool deletes nothing", async () => {
    const files = memoryFiles({ [path]: JSON.stringify({ passed: [] }) });

    await expect(readChainRecord(dir, files)).rejects.toThrow(
      /owner-main session clears the record.*by hand.*does not delete it/,
    );
    expect(files.texts.has(path)).toBe(true);
  });
});
