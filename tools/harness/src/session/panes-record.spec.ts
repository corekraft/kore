import { describe, expect, it } from "vitest";
import {
  briefPathOf,
  fileStopStore,
  parseStopRecord,
  stopRecordPath,
  STOP_RECORD_VERSION,
} from "./panes-record.js";

describe("briefPathOf names the brief file of a pane under the checkout's .kore/brief", () => {
  it("is the pane's name as a markdown file in .kore/brief under the root", () => {
    expect(briefPathOf("/repo", "issue-1")).toBe(
      "/repo/.kore/brief/issue-1.md",
    );
  });
});

const LISTED = {
  terminal: "t1",
  name: "issue-1",
  cwd: "/repo/.claude/worktrees/issue-1",
  labels: { "kore-session": "issue-1" },
};

function recordText(panes: unknown[]): string {
  return JSON.stringify({
    version: STOP_RECORD_VERSION,
    stoppedAt: "2026-12-03T02:00:00.000Z",
    panes,
  });
}

function fakeFs(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  return {
    files,
    fs: {
      exists: (path: string) => Promise.resolve(files.has(path)),
      readFile: (path: string) => Promise.resolve(files.get(path) ?? ""),
      writeFile: (path: string, text: string) => {
        files.set(path, text);
        return Promise.resolve();
      },
      remove: (path: string) => {
        files.delete(path);
        return Promise.resolve();
      },
    },
  };
}

describe("parseStopRecord reads each pane's launch", () => {
  it("reads a pane that records its launch argv", () => {
    const parsed = parseStopRecord(
      recordText([{ ...LISTED, launch: { argv: ["claude", "--agent", "x"] } }]),
    );

    expect(parsed).toEqual({
      record: {
        version: STOP_RECORD_VERSION,
        stoppedAt: "2026-12-03T02:00:00.000Z",
        panes: [{ ...LISTED, launch: { argv: ["claude", "--agent", "x"] } }],
      },
    });
  });

  it("reads the parent a pane records, so restart can hand it back", () => {
    const parsed = parseStopRecord(
      recordText([
        {
          ...LISTED,
          parent: "p1",
          launch: { argv: ["claude", "--agent", "x"] },
        },
      ]),
    );

    expect(parsed).toMatchObject({
      record: { panes: [{ ...LISTED, parent: "p1" }] },
    });
  });

  it("reads a pane recorded for a manual step, with its reason", () => {
    const parsed = parseStopRecord(
      recordText([
        { ...LISTED, launch: { manual: "its launch holds a secret" } },
      ]),
    );

    expect(parsed).toEqual({
      record: expect.objectContaining({
        panes: [
          expect.objectContaining({
            launch: { manual: "its launch holds a secret" },
          }),
        ],
      }),
    });
  });

  it("refuses a pane with neither a launch argv nor a manual reason", () => {
    expect(parseStopRecord(recordText([LISTED]))).toEqual({
      error:
        "the stop record has a pane with no usable terminal, name, cwd, labels or launch",
    });
  });

  it("refuses an argv that holds a non-string element", () => {
    expect(
      parseStopRecord(recordText([{ ...LISTED, launch: { argv: ["x", 3] } }])),
    ).toEqual({
      error:
        "the stop record has a pane with no usable terminal, name, cwd, labels or launch",
    });
  });
});

describe("fileStopStore says how to repair an unreadable record", () => {
  it("names the path and the repair, and never overwrites the file", async () => {
    const path = stopRecordPath("/repo");
    const { fs, files } = fakeFs({ [path]: "{not json" });
    const store = fileStopStore(fs, path);

    const read = await store.read();

    expect(read).toEqual({
      state: "unreadable",
      error: `the stop record is not JSON (${path}): inspect the file, then repair it or remove it`,
    });
    expect(files.get(path)).toBe("{not json");
  });

  it("reads back a record it wrote", async () => {
    const path = stopRecordPath("/repo");
    const { fs } = fakeFs();
    const store = fileStopStore(fs, path);
    const record = {
      version: STOP_RECORD_VERSION,
      stoppedAt: "2026-12-03T02:00:00.000Z",
      panes: [{ ...LISTED, launch: { argv: ["claude"] } }],
    };

    await store.write(record);

    expect(await store.read()).toEqual({ state: "read", record });
  });
});
