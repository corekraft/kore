import { describe, expect, it } from "vitest";
import { restartPanes } from "./panes-core.js";
import { memoryStore, recordOf } from "./panes-support.js";
import type { PaneRef } from "./panes-record.js";

const started = () => ({ ok: true as const });

describe("restartPanes starts each recorded launch again, in order", () => {
  it("runs each recorded pane in the recorded order, then clears the record", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2"]),
    });
    const relaunched: string[] = [];

    const outcome = await restartPanes({
      store: memory.store,
      relaunch: (pane) => {
        relaunched.push(pane.name);
        return Promise.resolve(started());
      },
    });

    expect(relaunched).toEqual(["issue-1", "issue-2"]);
    expect(outcome).toEqual({
      started: [
        expect.objectContaining({ name: "issue-1" }),
        expect.objectContaining({ name: "issue-2" }),
      ],
      manual: [],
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
        return Promise.resolve(started());
      },
    });

    expect(outcome).toEqual({ started: [], manual: [], remaining: [] });
    expect(relaunched).toEqual([]);
    expect(memory.clears()).toBe(0);
  });
});

describe("restartPanes leaves a pane it cannot relaunch to a manual step", () => {
  const manual: PaneRef = {
    terminal: "t1",
    name: "issue-1",
    cwd: "/repo/.claude/worktrees/issue-1",
    labels: { "kore-session": "issue-1" },
    launch: { manual: "its launch holds a secret in GH_TOKEN" },
  };

  it("does not run a manual pane, keeps it in the record, and reports it by name", async () => {
    const memory = memoryStore({
      state: "read",
      record: {
        ...recordOf([]),
        panes: [manual, recordOf(["issue-2"]).panes[0]!],
      },
    });
    const relaunched: string[] = [];

    const outcome = await restartPanes({
      store: memory.store,
      relaunch: (pane) => {
        relaunched.push(pane.name);
        return Promise.resolve(started());
      },
    });

    expect(relaunched).toEqual(["issue-2"]);
    expect(outcome).toMatchObject({
      started: [expect.objectContaining({ name: "issue-2" })],
      manual: [expect.objectContaining({ name: "issue-1" })],
      remaining: [expect.objectContaining({ name: "issue-1" })],
    });
    expect(memory.writes.at(-1)?.panes.map((pane) => pane.name)).toEqual([
      "issue-1",
    ]);
    expect(memory.clears()).toBe(0);
  });
});

describe("restartPanes records each start, so an interrupted restart does not repeat one", () => {
  it("drops each pane from the record as soon as it has started", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2", "issue-3"]),
    });
    const seenBeforeEachStart: string[][] = [];

    await restartPanes({
      store: memory.store,
      relaunch: () => {
        const current = memory.current();
        seenBeforeEachStart.push(
          current.state === "read"
            ? current.record.panes.map((pane) => pane.name)
            : [],
        );
        return Promise.resolve(started());
      },
    });

    expect(seenBeforeEachStart).toEqual([
      ["issue-1", "issue-2", "issue-3"],
      ["issue-2", "issue-3"],
      ["issue-3"],
    ]);
  });
});

describe("restartPanes keeps what it could not start", () => {
  it("keeps the failed pane and every later pane in the record, and names the cause", async () => {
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
            : started(),
        ),
    });

    expect(outcome).toMatchObject({
      started: [expect.objectContaining({ name: "issue-1" })],
      manual: [],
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
        return Promise.resolve(started());
      },
    });

    expect(outcome).toEqual({ refused: "the record has no version" });
    expect(relaunched).toEqual([]);
    expect(memory.writes).toEqual([]);
    expect(memory.clears()).toBe(0);
  });
});
