import { describe, expect, it } from "vitest";
import { panes, runRestart, runStop, type PaneOutput } from "./panes.js";
import {
  agentPane,
  clock,
  fakeTerminals,
  memoryStore,
  recordOf,
} from "./panes-support.js";

function collect() {
  const out: string[] = [];
  const err: string[] = [];
  const output: PaneOutput = {
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
  };
  return { output, out: () => out.join(""), err: () => err.join("") };
}

describe("runStop prints each pane it stopped", () => {
  it("names each stopped pane and exits 0", async () => {
    const terminals = fakeTerminals([
      agentPane("t1", "issue-1"),
      agentPane("t2", "issue-2"),
    ]);
    const printed = collect();

    const code = await runStop(printed.output, false, {
      terminals: terminals.ports,
      store: memoryStore().store,
      now: clock,
    });

    expect(code).toBe(0);
    expect(printed.out()).toBe("stopped issue-1 (t1)\nstopped issue-2 (t2)\n");
    expect(printed.err()).toBe("");
  });

  it("says no pane was stopped when none is live, and exits 0", async () => {
    const printed = collect();

    const code = await runStop(printed.output, false, {
      terminals: fakeTerminals([]).ports,
      store: memoryStore().store,
      now: clock,
    });

    expect(code).toBe(0);
    expect(printed.out()).toBe("no agent pane was live, so none was stopped\n");
  });

  it("names the pane that cannot be stopped on stderr and exits 1", async () => {
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      { kill: "t2" },
    );
    const printed = collect();

    const code = await runStop(printed.output, false, {
      terminals: terminals.ports,
      store: memoryStore().store,
      now: clock,
    });

    expect(code).toBe(1);
    expect(printed.out()).toBe("stopped issue-1 (t1)\n");
    expect(printed.err()).toContain(
      "cannot stop issue-2 (t2): hc refused to kill t2",
    );
  });

  it("prints one JSON object with the stopped panes under --json", async () => {
    const printed = collect();

    await runStop(printed.output, true, {
      terminals: fakeTerminals([agentPane("t1", "issue-1")]).ports,
      store: memoryStore().store,
      now: clock,
    });

    expect(JSON.parse(printed.out())).toEqual({
      stopped: [{ terminal: "t1", name: "issue-1" }],
    });
  });

  it("refuses with exit 1 and stops nothing while an unrestarted record exists", async () => {
    const terminals = fakeTerminals([agentPane("t9", "issue-9")]);
    const printed = collect();

    const code = await runStop(printed.output, false, {
      terminals: terminals.ports,
      store: memoryStore({ state: "read", record: recordOf(["issue-1"]) })
        .store,
      now: clock,
    });

    expect(code).toBe(1);
    expect(printed.err()).toContain("harness panes restart");
    expect(terminals.killed).toEqual([]);
  });
});

describe("runRestart prints each pane it started", () => {
  it("names each started pane, removes the record, and exits 0", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2"]),
    });
    const printed = collect();

    const code = await runRestart(printed.output, false, {
      store: memory.store,
      relaunch: () => Promise.resolve({ ok: true }),
    });

    expect(code).toBe(0);
    expect(printed.out()).toBe("started issue-1\nstarted issue-2\n");
    expect(memory.clears()).toBe(1);
  });

  it("says nothing was recorded when there is no stop record, and exits 0", async () => {
    const printed = collect();

    const code = await runRestart(printed.output, false, {
      store: memoryStore().store,
      relaunch: () => Promise.resolve({ ok: true }),
    });

    expect(code).toBe(0);
    expect(printed.out()).toBe(
      "the stop record lists no agent pane, so none was started\n",
    );
  });

  it("names the pane that cannot start, keeps the rest in the record, and exits 1", async () => {
    const printed = collect();

    const code = await runRestart(printed.output, false, {
      store: memoryStore({
        state: "read",
        record: recordOf(["issue-1", "issue-2"]),
      }).store,
      relaunch: (pane) =>
        Promise.resolve(
          pane.name === "issue-1"
            ? { ok: false, cause: "no launch is recorded" }
            : { ok: true },
        ),
    });

    expect(code).toBe(1);
    expect(printed.err()).toContain(
      "cannot start issue-1: no launch is recorded. 2 pane(s) stay in the stop record",
    );
  });

  it("prints the started, remaining and failed panes as one JSON object under --json", async () => {
    const printed = collect();

    await runRestart(printed.output, true, {
      store: memoryStore({
        state: "read",
        record: recordOf(["issue-1", "issue-2"]),
      }).store,
      relaunch: (pane) =>
        Promise.resolve(
          pane.name === "issue-2"
            ? { ok: false, cause: "no launch is recorded" }
            : { ok: true },
        ),
    });

    expect(JSON.parse(printed.out())).toEqual({
      started: ["issue-1"],
      remaining: ["issue-2"],
      failed: { name: "issue-2", cause: "no launch is recorded" },
    });
  });
});

describe("the panes commands", () => {
  it("are stop and restart, each with help that names the reboot", () => {
    expect(Object.keys(panes)).toEqual(["stop", "restart"]);
    expect(panes.stop.help.when).toContain("reboot");
    expect(panes.restart.help.when).toContain("reboot");
  });
});
