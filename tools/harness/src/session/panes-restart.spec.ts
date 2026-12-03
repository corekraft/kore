import { describe, expect, it } from "vitest";
import { restartPanes } from "./panes-core.js";
import { memoryStore, recordOf } from "./panes-support.js";

describe("restartPanes starts only what the stop recorded", () => {
  it("starts the recorded panes in recorded order, then clears the record", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2"]),
    });
    const started: string[] = [];

    const outcome = await restartPanes({
      store: memory.store,
      relaunch: (pane) => {
        started.push(pane.name);
        return Promise.resolve({ ok: true });
      },
    });

    expect(started).toEqual(["issue-1", "issue-2"]);
    expect(outcome).toEqual({
      started: [
        expect.objectContaining({ name: "issue-1" }),
        expect.objectContaining({ name: "issue-2" }),
      ],
      remaining: [],
    });
    expect(memory.clears()).toBe(1);
  });

  it("starts nothing and clears nothing when there is no stop record", async () => {
    const memory = memoryStore();
    const relaunched: string[] = [];

    const outcome = await restartPanes({
      store: memory.store,
      relaunch: (pane) => {
        relaunched.push(pane.name);
        return Promise.resolve({ ok: true });
      },
    });

    expect(outcome).toEqual({ started: [], remaining: [] });
    expect(relaunched).toEqual([]);
    expect(memory.clears()).toBe(0);
  });
});

describe("restartPanes keeps what it could not start", () => {
  it("keeps the panes it could not start in the record and names the cause", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2", "issue-3"]),
    });

    const outcome = await restartPanes({
      store: memory.store,
      relaunch: (pane) =>
        Promise.resolve(
          pane.name === "issue-2"
            ? { ok: false, cause: "no launch is recorded for issue-2" }
            : { ok: true },
        ),
    });

    expect(outcome).toMatchObject({
      started: [expect.objectContaining({ name: "issue-1" })],
      failed: {
        pane: expect.objectContaining({ name: "issue-2" }),
        cause: "no launch is recorded for issue-2",
      },
      remaining: [
        expect.objectContaining({ name: "issue-2" }),
        expect.objectContaining({ name: "issue-3" }),
      ],
    });
    expect(memory.writes.at(-1)?.panes.map((pane) => pane.name)).toEqual([
      "issue-2",
      "issue-3",
    ]);
    expect(memory.clears()).toBe(0);
  });

  it("starts nothing when the record cannot be read, and leaves it alone", async () => {
    const memory = memoryStore({
      state: "unreadable",
      error: "the record has no version",
    });
    const relaunched: string[] = [];

    const outcome = await restartPanes({
      store: memory.store,
      relaunch: (pane) => {
        relaunched.push(pane.name);
        return Promise.resolve({ ok: true });
      },
    });

    expect(outcome).toEqual({ refused: "the record has no version" });
    expect(relaunched).toEqual([]);
    expect(memory.writes).toEqual([]);
    expect(memory.clears()).toBe(0);
  });
});
