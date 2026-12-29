import { describe, expect, test } from "vitest";
import {
  recordPath,
  StateRecord,
  type StateFiles,
} from "./openbao-local-login-state.js";

const path = recordPath("/work/proof");

function memory(texts: Record<string, string> = {}): {
  files: StateFiles;
  texts: Map<string, string>;
} {
  const stored = new Map(Object.entries(texts));
  const files: StateFiles = {
    exists: async (name) => stored.has(name),
    read: async (name) => {
      const text = stored.get(name);
      if (text === undefined) {
        throw new Error(`no file ${name}`);
      }
      return text;
    },
    write: async (name, text) => {
      stored.set(name, text);
    },
    makeDirectory: async () => undefined,
    remove: async () => undefined,
  };
  return { files, texts: stored };
}

describe("StateRecord: the file", () => {
  test("lives in the state directory, under the record name", () => {
    expect(path).toBe("/work/proof/record.json");
  });

  test("loads nothing when no record stands", async () => {
    const { files } = memory();

    await expect(StateRecord.load(path, files)).resolves.toBeUndefined();
  });

  test("creates an empty record that lists no step and says no namespace is made", async () => {
    const { files, texts } = memory();

    const record = await StateRecord.create(path, files);

    expect(record.namespaceMadeByRun).toBe(false);
    expect(record.hasPassed("make-seal-key")).toBe(false);
    expect(JSON.parse(texts.get(path) ?? "null")).toEqual({
      namespaceMadeByRun: false,
      passed: [],
    });
  });
});

describe("StateRecord: the steps", () => {
  test("keeps each passed step once, and saves it", async () => {
    const { files, texts } = memory();
    const record = await StateRecord.create(path, files);

    await record.markPassed("make-seal-key");
    await record.markPassed("make-seal-key");

    expect(record.hasPassed("make-seal-key")).toBe(true);
    expect(JSON.parse(texts.get(path) ?? "null").passed).toEqual([
      "make-seal-key",
    ]);
  });

  test("records that this run made the namespace, and a later load reads it", async () => {
    const { files } = memory();
    const record = await StateRecord.create(path, files);

    await record.markNamespaceMade();
    const loaded = await StateRecord.load(path, files);

    expect(loaded?.namespaceMadeByRun).toBe(true);
  });

  test("holds no secret value, only step names and the namespace flag", async () => {
    const { files, texts } = memory();
    const record = await StateRecord.create(path, files);

    await record.markPassed("login-as-bootstrap");
    await record.markNamespaceMade();

    expect(texts.get(path)).not.toMatch(/hvs\.|share|token/);
  });
});

describe("StateRecord: a record it cannot read", () => {
  test("refuses a record that is not JSON, names the file, and changes nothing", async () => {
    const { files, texts } = memory({ [path]: "{" });

    await expect(StateRecord.load(path, files)).rejects.toThrow(
      `The record ${path} is not a record of this proof`,
    );
    expect(texts.get(path)).toBe("{");
  });

  test("refuses a record whose fields have the wrong type", async () => {
    const { files } = memory({
      [path]: JSON.stringify({ namespaceMadeByRun: "yes", passed: [] }),
    });

    await expect(StateRecord.load(path, files)).rejects.toThrow(
      /is not a record of this proof/,
    );
  });
});
