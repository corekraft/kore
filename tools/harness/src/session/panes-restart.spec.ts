import { describe, expect, it } from "vitest";
import { restartPanes, type RestartPorts } from "./panes-core.js";
import { memoryStore, recordOf } from "./panes-support.js";
import type { PaneRef } from "./panes-record.js";
import type { Relaunched } from "./panes-launch.js";

const started = (terminal: string): Relaunched => ({ ok: true, terminal });
const fresh = (pane: PaneRef) => Promise.resolve(started(`n-${pane.name}`));

function rebinds(): {
  log: [string, string][];
  rebind: RestartPorts["rebind"];
} {
  const log: [string, string][] = [];
  return {
    log,
    rebind: (name, terminal) => {
      log.push([name, terminal]);
      return Promise.resolve();
    },
  };
}

describe("restartPanes starts each recorded launch again, in order", () => {
  it("runs each recorded pane in the recorded order, then clears the record", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2"]),
    });
    const relaunched: string[] = [];
    const bound = rebinds();

    const outcome = await restartPanes({
      store: memory.store,
      rebind: bound.rebind,
      relaunch: (pane) => {
        relaunched.push(pane.name);
        return fresh(pane);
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
      unparented: [],
    });
    expect(memory.clears()).toBe(1);
  });

  it("starts nothing and clears nothing when there is no stop record", async () => {
    const memory = memoryStore();
    const relaunched: string[] = [];
    const bound = rebinds();

    const outcome = await restartPanes({
      store: memory.store,
      rebind: bound.rebind,
      relaunch: (pane) => {
        relaunched.push(pane.name);
        return fresh(pane);
      },
    });

    expect(outcome).toEqual({
      started: [],
      manual: [],
      remaining: [],
      unparented: [],
    });
    expect(relaunched).toEqual([]);
    expect(memory.clears()).toBe(0);
  });
});

describe("restartPanes rebinds each started pane to the terminal hc gave it", () => {
  it("rebinds every started pane's session name to its new terminal id", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2"]),
    });
    const bound = rebinds();

    await restartPanes({
      store: memory.store,
      rebind: bound.rebind,
      relaunch: fresh,
    });

    expect(bound.log).toEqual([
      ["issue-1", "n-issue-1"],
      ["issue-2", "n-issue-2"],
    ]);
  });

  it("does not rebind a pane it did not start", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2"]),
    });
    const bound = rebinds();

    await restartPanes({
      store: memory.store,
      rebind: bound.rebind,
      relaunch: (pane) =>
        pane.name === "issue-2"
          ? Promise.resolve({ ok: false, cause: "hc refused" })
          : fresh(pane),
    });

    expect(bound.log).toEqual([["issue-1", "n-issue-1"]]);
  });
});

describe("restartPanes restores each parent that an earlier restart in the run moved", () => {
  it("hands a child the new id of its parent when the parent was restarted first", async () => {
    const parent = recordOf(["issue-1"]).panes[0]!;
    const child: PaneRef = {
      ...recordOf(["issue-2"]).panes[0]!,
      parent: parent.terminal,
    };
    const memory = memoryStore({
      state: "read",
      record: { ...recordOf([]), panes: [parent, child] },
    });
    const parents: (string | undefined)[] = [];

    await restartPanes({
      store: memory.store,
      rebind: rebinds().rebind,
      relaunch: (pane, parentId) => {
        parents.push(parentId);
        return fresh(pane);
      },
    });

    expect(parents).toEqual([undefined, "n-issue-1"]);
  });
});

describe("restartPanes keeps each child's parent current, and names a parent it cannot restore", () => {
  it("rewrites a child still in the record to its parent's new id, so a rerun finds the parent", async () => {
    const parent = recordOf(["issue-1"]).panes[0]!;
    const child: PaneRef = {
      ...recordOf(["issue-2"]).panes[0]!,
      parent: parent.terminal,
    };
    const memory = memoryStore({
      state: "read",
      record: { ...recordOf([]), panes: [parent, child] },
    });

    await restartPanes({
      store: memory.store,
      rebind: rebinds().rebind,
      relaunch: (pane) =>
        pane.name === "issue-2"
          ? Promise.resolve({ ok: false, cause: "hc refused" })
          : fresh(pane),
    });

    expect(memory.writes.at(-1)?.panes).toEqual([
      expect.objectContaining({ name: "issue-2", parent: "n-issue-1" }),
    ]);
  });

  it("names a child whose parent hc would not restore, and still starts it", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1"]),
    });

    const outcome = await restartPanes({
      store: memory.store,
      rebind: rebinds().rebind,
      relaunch: (pane) =>
        Promise.resolve({
          ok: true,
          terminal: `n-${pane.name}`,
          unparented: "its parent t9 is not live",
        }),
    });

    expect(outcome).toMatchObject({
      started: [expect.objectContaining({ name: "issue-1" })],
      unparented: [
        {
          pane: expect.objectContaining({ name: "issue-1" }),
          cause: "its parent t9 is not live",
        },
      ],
      remaining: [],
    });
  });
});

describe("restartPanes leaves a pane it cannot relaunch to a manual step", () => {
  const manual: PaneRef = {
    terminal: "t1",
    name: "issue-1",
    cwd: "/repo/.claude/worktrees/issue-1",
    labels: { "kore-session": "issue-1" },
    launch: { manual: "its launch is not the known session exec shape" },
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
      rebind: rebinds().rebind,
      relaunch: (pane) => {
        relaunched.push(pane.name);
        return fresh(pane);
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
      rebind: rebinds().rebind,
      relaunch: (pane) => {
        const current = memory.current();
        seenBeforeEachStart.push(
          current.state === "read"
            ? current.record.panes.map((item) => item.name)
            : [],
        );
        return fresh(pane);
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
      rebind: rebinds().rebind,
      relaunch: (pane) =>
        pane.name === "issue-2"
          ? Promise.resolve({
              ok: false,
              cause: "no launch is recorded for issue-2",
            })
          : fresh(pane),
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
      rebind: rebinds().rebind,
      relaunch: (pane) => {
        relaunched.push(pane.name);
        return fresh(pane);
      },
    });

    expect(outcome).toEqual({ refused: "the record has no version" });
    expect(relaunched).toEqual([]);
    expect(memory.writes).toEqual([]);
    expect(memory.clears()).toBe(0);
  });
});
