import { describe, expect, it } from "vitest";
import type { FileSystem } from "../runtime/index.js";
import {
  fileStopStore,
  parseStopRecord,
  stopRecordPath,
  type StopRecord,
} from "./panes-record.js";

const RECORD: StopRecord = {
  version: 1,
  stoppedAt: "2026-12-03T02:00:00.000Z",
  panes: [
    {
      terminal: "t1",
      name: "issue-1",
      cwd: "/repo/.claude/worktrees/issue-1",
      labels: { "kore-session": "issue-1" },
    },
  ],
};

type StoreFs = Pick<FileSystem, "exists" | "readFile" | "writeFile" | "remove">;

function memoryFs(files: Record<string, string> = {}) {
  const contents = new Map(Object.entries(files));
  const removed: string[] = [];
  const fs: StoreFs = {
    exists: (path) => Promise.resolve(contents.has(path)),
    readFile: (path) => {
      const text = contents.get(path);
      return text === undefined
        ? Promise.reject(new Error(`no file ${path}`))
        : Promise.resolve(text);
    },
    writeFile: (path, content) => {
      contents.set(path, content);
      return Promise.resolve();
    },
    remove: (path) => {
      removed.push(path);
      contents.delete(path);
      return Promise.resolve();
    },
  };
  return { fs, contents, removed };
}

describe("parseStopRecord reads only a record it can verify", () => {
  it("reads back the record it wrote", () => {
    expect(parseStopRecord(JSON.stringify(RECORD))).toEqual({ record: RECORD });
  });

  it("refuses text that is not JSON", () => {
    expect(parseStopRecord("{not json")).toMatchObject({
      error: expect.stringContaining("not JSON"),
    });
  });

  it("refuses a record of another version", () => {
    const other = { ...RECORD, version: 2 };
    expect(parseStopRecord(JSON.stringify(other))).toMatchObject({
      error: expect.stringContaining("version"),
    });
  });

  it("refuses a pane with no name", () => {
    const broken = {
      ...RECORD,
      panes: [{ terminal: "t1", cwd: "/repo", labels: {} }],
    };
    expect(parseStopRecord(JSON.stringify(broken))).toMatchObject({
      error: expect.stringContaining("pane"),
    });
  });

  it("refuses a label whose value is not text", () => {
    const broken = {
      ...RECORD,
      panes: [
        {
          terminal: "t1",
          name: "issue-1",
          cwd: "/repo",
          labels: { "kore-session": 7 },
        },
      ],
    };
    expect(parseStopRecord(JSON.stringify(broken))).toMatchObject({
      error: expect.stringContaining("pane"),
    });
  });
});

describe("fileStopStore keeps the record in one file", () => {
  it("reports no record when the file is absent", async () => {
    const { fs } = memoryFs();
    const store = fileStopStore(fs, "/repo/.kore/state/agent-panes/stop.json");

    expect(await store.read()).toEqual({ state: "absent" });
  });

  it("reads the record the file holds", async () => {
    const path = "/repo/.kore/state/agent-panes/stop.json";
    const { fs } = memoryFs({ [path]: JSON.stringify(RECORD) });

    expect(await fileStopStore(fs, path).read()).toEqual({
      state: "read",
      record: RECORD,
    });
  });

  it("reports an unreadable file with its path, and leaves the file alone", async () => {
    const path = "/repo/.kore/state/agent-panes/stop.json";
    const { fs, contents, removed } = memoryFs({ [path]: "garbage" });
    const store = fileStopStore(fs, path);

    expect(await store.read()).toMatchObject({
      state: "unreadable",
      error: expect.stringContaining(path),
    });
    expect(removed).toEqual([]);
    expect(contents.has(path)).toBe(true);
  });

  it("writes the record as JSON to its own path", async () => {
    const path = "/repo/.kore/state/agent-panes/stop.json";
    const { fs, contents } = memoryFs();

    await fileStopStore(fs, path).write(RECORD);

    expect(JSON.parse(contents.get(path) ?? "null")).toEqual(RECORD);
  });

  it("removes the file on clear, and does nothing when it is absent", async () => {
    const path = "/repo/.kore/state/agent-panes/stop.json";
    const present = memoryFs({ [path]: JSON.stringify(RECORD) });
    const absent = memoryFs();

    await fileStopStore(present.fs, path).clear();
    await fileStopStore(absent.fs, path).clear();

    expect(present.removed).toEqual([path]);
    expect(absent.removed).toEqual([]);
  });
});

describe("stopRecordPath names the record under the checkout's state", () => {
  it("puts the record in the agent-panes state folder of the root", () => {
    expect(stopRecordPath("/repo")).toBe(
      "/repo/.kore/state/agent-panes/stop.json",
    );
  });
});
