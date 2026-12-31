import { describe, expect, test, vi } from "vitest";
import type { StateFiles } from "./openbao-local-login-state.js";
import {
  chainStateRoot,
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

describe("chainStateRoot", () => {
  test("puts the chain's state directory under the checkout root", () => {
    expect(chainStateRoot("/repo")).toBe("/repo/.kore/openbao-local-chain");
  });
});

describe("openChainRecord", () => {
  test("makes the state directory, and creates a record when none stands", async () => {
    const files = memoryFiles();

    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );

    expect(files.makeDirectory).toHaveBeenCalledWith(
      "/repo/.kore/openbao-local-chain",
    );
    expect(record.hasPassed("install-and-login-then-open")).toBe(false);
    expect(files.texts.has("/repo/.kore/openbao-local-chain/record.json")).toBe(
      true,
    );
  });

  test("opens the record of an earlier start, and keeps the steps it passed", async () => {
    const files = memoryFiles({
      "/repo/.kore/openbao-local-chain/record.json": JSON.stringify({
        version: 2,
        namespaceMadeByRun: false,
        passed: ["install-and-login-then-open"],
      }),
    });

    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );

    expect(record.hasPassed("install-and-login-then-open")).toBe(true);
    expect(record.hasPassed("apply-with-wrong-cluster-name")).toBe(false);
  });

  test("records a passed step, and writes it to the record file", async () => {
    const files = memoryFiles();
    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );

    await record.markPassed("install-and-login-then-open");

    expect(
      files.texts.get("/repo/.kore/openbao-local-chain/record.json"),
    ).toContain("install-and-login-then-open");
  });

  test("refuses a record that is not a record of a proof, and changes it not", async () => {
    const files = memoryFiles({
      "/repo/.kore/openbao-local-chain/record.json": "not json",
    });

    await expect(
      openChainRecord("/repo/.kore/openbao-local-chain", files),
    ).rejects.toThrow(/is not a record of this proof/);
    expect(files.texts.get("/repo/.kore/openbao-local-chain/record.json")).toBe(
      "not json",
    );
  });
});

describe("openChainRecord: the namespaces the run made", () => {
  test("records a namespace with its uid and whether the run made it, and a later start reads it", async () => {
    const files = memoryFiles();
    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );

    await record.markNamespace("openbao", { createdByRun: true, uid: "uid-1" });

    const later = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    expect(later.namespaceEntry("openbao")).toEqual({
      createdByRun: true,
      uid: "uid-1",
    });
  });

  test("forgets a namespace, and a later start no longer reads it", async () => {
    const files = memoryFiles();
    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    await record.markNamespace("openbao", { createdByRun: true, uid: "uid-1" });

    await record.forgetNamespace("openbao");

    expect(record.namespaceEntry("openbao")).toBeUndefined();
  });

  test("refuses a namespace entry that holds no uid text, and changes the record not", async () => {
    const files = memoryFiles({
      "/repo/.kore/openbao-local-chain/record.json": JSON.stringify({
        version: 2,
        passed: [],
        namespaces: { openbao: { createdByRun: true } },
      }),
    });

    await expect(
      openChainRecord("/repo/.kore/openbao-local-chain", files),
    ).rejects.toThrow(/is not a record of this proof/);
  });

  test("clears the steps, the written paths and the namespaces when a way back starts again", async () => {
    const files = memoryFiles();
    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    await record.markPassed("install-and-login-then-open");
    await record.markWritten("kore-workers/acme/made-up-payments");
    await record.markNamespace("openbao", { createdByRun: true, uid: "uid-1" });

    await record.startAgain(undefined);

    const later = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    expect(later.hasPassed("install-and-login-then-open")).toBe(false);
    expect(later.hasWritten("kore-workers/acme/made-up-payments")).toBe(false);
    expect(later.namespaceEntry("openbao")).toBeUndefined();
  });
});

describe("readChainRecord", () => {
  test("answers none, and creates no record and no directory, when no record stands", async () => {
    const files = memoryFiles();

    const record = await readChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );

    expect(record).toBeUndefined();
    expect(files.makeDirectory).not.toHaveBeenCalled();
    expect(files.texts.size).toBe(0);
  });

  test("reads the record of an earlier start without changing it", async () => {
    const files = memoryFiles();
    const written = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    await written.markNamespace("openbao", {
      createdByRun: true,
      uid: "uid-1",
    });
    const before = files.texts.get(
      "/repo/.kore/openbao-local-chain/record.json",
    );

    const record = await readChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );

    expect(record?.namespaceEntry("openbao")).toEqual({
      createdByRun: true,
      uid: "uid-1",
    });
    expect(files.texts.get("/repo/.kore/openbao-local-chain/record.json")).toBe(
      before,
    );
  });
});

describe("openChainRecord: the kept list of written paths", () => {
  const acme = "kore-workers/acme/made-up-payments";
  const globex = "kore-workers/globex/made-up-payments";
  const listed = { namespaceUid: "uid-openbao", paths: [acme] };

  test("a start after a way back that kept the store reads a listed path as written, and an unlisted path as not written", async () => {
    const files = memoryFiles();
    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    await record.startAgain(listed);

    const later = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );

    expect(later.hasWritten(acme)).toBe(true);
    expect(later.hasWritten(globex)).toBe(false);
    expect(later.keptWritten()).toEqual(listed);
  });

  test("drops the list, and a later start reads no path as written", async () => {
    const files = memoryFiles();
    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    await record.startAgain(listed);

    await record.dropKept();

    const later = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    expect(later.keptWritten()).toBeUndefined();
    expect(later.hasWritten(acme)).toBe(false);
  });

  test("a start again keeps the list it is given, and clears the steps that passed", async () => {
    const files = memoryFiles();
    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    await record.markPassed("install-and-login-then-open");

    await record.startAgain(listed);

    expect(record.hasPassed("install-and-login-then-open")).toBe(false);
    expect(record.keptWritten()).toEqual(listed);
  });

  test("refuses a kept list whose paths are not text, and changes the record not", async () => {
    const files = memoryFiles({
      "/repo/.kore/openbao-local-chain/record.json": JSON.stringify({
        version: 2,
        passed: [],
        keptWritten: { namespaceUid: "uid-openbao", paths: [1] },
      }),
    });

    await expect(
      openChainRecord("/repo/.kore/openbao-local-chain", files),
    ).rejects.toThrow(/is not a record of this proof/);
  });
});

describe("openChainRecord: the paths the run wrote", () => {
  test("records a written path, and a later start reads it as written", async () => {
    const files = memoryFiles();
    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );

    expect(record.hasWritten("kore-workers/acme/made-up-payments")).toBe(false);
    await record.markWritten("kore-workers/acme/made-up-payments");

    const later = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );
    expect(later.hasWritten("kore-workers/acme/made-up-payments")).toBe(true);
    expect(later.hasWritten("kore-workers/globex/made-up-payments")).toBe(
      false,
    );
  });

  test("opens a record of an earlier start that holds no written path, as none written", async () => {
    const files = memoryFiles({
      "/repo/.kore/openbao-local-chain/record.json": JSON.stringify({
        version: 2,
        passed: ["install-and-login-then-open"],
      }),
    });

    const record = await openChainRecord(
      "/repo/.kore/openbao-local-chain",
      files,
    );

    expect(record.hasWritten("kore-workers/acme/made-up-payments")).toBe(false);
  });

  test("refuses a record whose written paths are not a list of text", async () => {
    const files = memoryFiles({
      "/repo/.kore/openbao-local-chain/record.json": JSON.stringify({
        version: 2,
        passed: [],
        written: "kore-workers/acme/made-up-payments",
      }),
    });

    await expect(
      openChainRecord("/repo/.kore/openbao-local-chain", files),
    ).rejects.toThrow(/is not a record of this proof/);
  });
});
