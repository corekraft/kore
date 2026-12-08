import { describe, expect, it } from "vitest";
import { restartPanes, type RestartPorts } from "./panes-restart-core.js";
import type {
  PaneRef,
  PaneStore,
  ReadStop,
  StopRecord,
} from "./panes-record.js";
import type { Relaunched } from "./panes-launch.js";

const ARGV = ["node", "harness.mjs", "session", "exec", "--role", "issue"];

function pane(name: string, extra: Partial<PaneRef> = {}): PaneRef {
  return {
    terminal: `t-${name}`,
    name,
    cwd: `/repo/.claude/worktrees/${name}`,
    labels: { "kore-session": name },
    launch: { argv: ARGV },
    ...extra,
  };
}

function recordOf(panes: PaneRef[]): StopRecord {
  return { version: 1, stoppedAt: "2026-12-03T02:00:00.000Z", panes };
}

const names = (panes: PaneRef[]) => panes.map((item) => item.name);

const relaunchOk = (item: PaneRef): Promise<Relaunched> =>
  Promise.resolve({ ok: true, terminal: `n-${item.name}` });

const relaunchFails =
  (failing: string, cause: string) =>
  (item: PaneRef): Promise<Relaunched> =>
    Promise.resolve(
      item.name === failing
        ? { ok: false, cause }
        : { ok: true, terminal: `n-${item.name}` },
    );

async function run(
  read: ReadStop,
  relaunch: RestartPorts["relaunch"] = relaunchOk,
) {
  const writes: StopRecord[] = [];
  let clears = 0;
  const store: PaneStore = {
    read: () => Promise.resolve(read),
    write: (record) => {
      writes.push(record);
      return Promise.resolve();
    },
    clear: () => {
      clears += 1;
      return Promise.resolve();
    },
  };
  const bound: [string, string][] = [];
  const outcome = await restartPanes({
    store,
    relaunch,
    rebind: (name, terminal) => {
      bound.push([name, terminal]);
      return Promise.resolve();
    },
  });
  return { outcome, writes, bound, clears: () => clears };
}

const mustNotRelaunch = (): Promise<Relaunched> =>
  Promise.reject(new Error("the pane was relaunched"));

describe("restartPanes without a readable stop record", () => {
  it("reports nothing started and neither relaunches nor writes the store", async () => {
    const result = await run({ state: "absent" }, mustNotRelaunch);

    expect(result.outcome).toEqual({
      started: [],
      manual: [],
      unparented: [],
      remaining: [],
    });
    expect(result.writes).toEqual([]);
    expect(result.clears()).toBe(0);
  });

  it("refuses with the read error and leaves the record alone", async () => {
    const result = await run(
      { state: "unreadable", error: "the record has no version" },
      mustNotRelaunch,
    );

    expect(result.outcome).toEqual({ refused: "the record has no version" });
    expect(result.writes).toEqual([]);
    expect(result.clears()).toBe(0);
  });
});

describe("restartPanes starts each recorded pane in order", () => {
  it("starts every pane in the recorded order and clears the record once all have started", async () => {
    const result = await run({
      state: "read",
      record: recordOf([pane("issue-1"), pane("issue-2")]),
    });

    expect(result.outcome).toEqual({
      started: [pane("issue-1"), pane("issue-2")],
      manual: [],
      unparented: [],
      remaining: [],
    });
    expect(result.bound).toEqual([
      ["issue-1", "n-issue-1"],
      ["issue-2", "n-issue-2"],
    ]);
    expect(result.clears()).toBe(1);
  });

  it("drops each pane from the record as it starts, so an interrupted restart does not repeat one", async () => {
    const result = await run({
      state: "read",
      record: recordOf([pane("issue-1"), pane("issue-2"), pane("issue-3")]),
    });

    expect(result.writes.map((record) => names(record.panes))).toEqual([
      ["issue-2", "issue-3"],
      ["issue-3"],
    ]);
    expect(result.clears()).toBe(1);
  });
});

describe("restartPanes hands a child the new id of a parent it restarted earlier", () => {
  it("passes the parent's new terminal id, not its old one, to the child's relaunch", async () => {
    const parent = pane("issue-1");
    const child = pane("issue-2", { parent: parent.terminal });
    const parents: (string | undefined)[] = [];

    await run(
      { state: "read", record: recordOf([parent, child]) },
      (item, parentId) => {
        parents.push(parentId);
        return relaunchOk(item);
      },
    );

    expect(parents).toEqual([undefined, "n-issue-1"]);
  });

  it("rewrites a child still in the record to its parent's new id, so a rerun finds the parent", async () => {
    const parent = pane("issue-1");
    const child = pane("issue-2", { parent: parent.terminal });

    const result = await run(
      { state: "read", record: recordOf([parent, child]) },
      relaunchFails("issue-2", "hc refused"),
    );

    expect(result.writes.at(-1)?.panes).toEqual([
      pane("issue-2", { parent: "n-issue-1" }),
    ]);
  });

  it("names a child whose parent hc would not restore, and still starts the child", async () => {
    const result = await run(
      { state: "read", record: recordOf([pane("issue-1")]) },
      (item) =>
        Promise.resolve({
          ok: true,
          terminal: `n-${item.name}`,
          unparented: "its parent t9 is not live",
        }),
    );

    expect(result.outcome).toEqual({
      started: [pane("issue-1")],
      manual: [],
      unparented: [
        { pane: pane("issue-1"), cause: "its parent t9 is not live" },
      ],
      remaining: [],
    });
    expect(result.clears()).toBe(1);
  });
});

describe("restartPanes leaves a pane with no relaunchable launch to a manual step", () => {
  const manual = pane("issue-1", {
    launch: { manual: "its launch is not the known session exec shape" },
  });

  it("does not relaunch a manual pane, keeps it in the record, and reports it by name", async () => {
    const relaunch = (item: PaneRef): Promise<Relaunched> =>
      item.name === "issue-1" ? mustNotRelaunch() : relaunchOk(item);

    const result = await run(
      { state: "read", record: recordOf([manual, pane("issue-2")]) },
      relaunch,
    );

    expect(result.outcome).toMatchObject({
      started: [expect.objectContaining({ name: "issue-2" })],
      manual: [expect.objectContaining({ name: "issue-1" })],
      remaining: [expect.objectContaining({ name: "issue-1" })],
    });
    expect(names(result.writes.at(-1)?.panes ?? [])).toEqual(["issue-1"]);
    expect(result.clears()).toBe(0);
  });
});

describe("restartPanes keeps what it could not start, and names the cause", () => {
  it("stops at the failed pane, keeps it and every later pane in the record, and names the cause", async () => {
    const result = await run(
      {
        state: "read",
        record: recordOf([pane("issue-1"), pane("issue-2"), pane("issue-3")]),
      },
      relaunchFails("issue-2", "no launch is recorded for issue-2"),
    );

    expect(result.bound).toEqual([["issue-1", "n-issue-1"]]);
    expect(result.outcome).toEqual({
      started: [pane("issue-1")],
      manual: [],
      unparented: [],
      failed: {
        pane: pane("issue-2"),
        cause: "no launch is recorded for issue-2",
      },
      remaining: [pane("issue-2"), pane("issue-3")],
    });
    expect(names(result.writes.at(-1)?.panes ?? [])).toEqual([
      "issue-2",
      "issue-3",
    ]);
    expect(result.clears()).toBe(0);
  });

  it("keeps the whole record when the first pane fails, because nothing has started", async () => {
    const result = await run(
      { state: "read", record: recordOf([pane("issue-1"), pane("issue-2")]) },
      relaunchFails("issue-1", "hc refused"),
    );

    expect(result.outcome).toEqual({
      started: [],
      manual: [],
      unparented: [],
      failed: { pane: pane("issue-1"), cause: "hc refused" },
      remaining: [pane("issue-1"), pane("issue-2")],
    });
    expect(result.writes).toEqual([
      recordOf([pane("issue-1"), pane("issue-2")]),
    ]);
    expect(result.clears()).toBe(0);
  });
});
