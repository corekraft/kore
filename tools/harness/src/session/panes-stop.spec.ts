import { describe, expect, it } from "vitest";
import type { Terminal } from "../terminal/index.js";
import { stopPanes } from "./panes-core.js";
import {
  agentPane,
  clock,
  fakeTerminals,
  memoryStore,
  recordOf,
  type TerminalPorts,
} from "./panes-support.js";

describe("stopPanes stops the live agent panes", () => {
  it("kills and removes each live agent pane and records it before the next one", async () => {
    const terminals = fakeTerminals([
      agentPane("t1", "issue-1"),
      agentPane("t2", "issue-2"),
    ]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
    });

    expect(outcome).toEqual({
      stopped: [
        expect.objectContaining({ terminal: "t1", name: "issue-1" }),
        expect.objectContaining({ terminal: "t2", name: "issue-2" }),
      ],
    });
    expect(terminals.killed).toEqual(["t1", "t2"]);
    expect(terminals.removed).toEqual(["t1", "t2"]);
    expect(memory.writes.map((record) => record.panes.length)).toEqual([1, 2]);
    expect(memory.writes[1]?.stoppedAt).toBe("2026-12-03T02:00:00.000Z");
  });

  it("leaves finished terminals and terminals without a session label alone", async () => {
    const finished: Terminal = {
      ...agentPane("t1", "issue-1"),
      state: "finished",
    };
    const unlabelled: Terminal = {
      id: "t2",
      state: "live",
      labels: {},
      cwd: "/repo",
    };
    const terminals = fakeTerminals([
      finished,
      unlabelled,
      agentPane("t3", "issue-3"),
    ]);

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memoryStore().store,
      now: clock,
    });

    expect(outcome).toEqual({
      stopped: [expect.objectContaining({ terminal: "t3" })],
    });
    expect(terminals.killed).toEqual(["t3"]);
  });

  it("writes no record and stops nothing when no agent pane is live", async () => {
    const terminals = fakeTerminals([]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
    });

    expect(outcome).toEqual({ stopped: [] });
    expect(memory.writes).toEqual([]);
    expect(terminals.killed).toEqual([]);
  });
});

describe("stopPanes refuses before it touches a pane", () => {
  it("refuses while an earlier record still lists panes not yet restarted", async () => {
    const terminals = fakeTerminals([agentPane("t9", "issue-9")]);

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memoryStore({ state: "read", record: recordOf(["issue-1"]) })
        .store,
      now: clock,
    });

    expect(outcome).toMatchObject({
      refused: expect.stringContaining("restart"),
    });
    expect(terminals.killed).toEqual([]);
  });

  it("refuses when the existing record cannot be read", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memoryStore({
        state: "unreadable",
        error: "the record is not JSON",
      }).store,
      now: clock,
    });

    expect(outcome).toEqual({ refused: "the record is not JSON" });
    expect(terminals.killed).toEqual([]);
  });

  it("refuses with the listing cause when the panes cannot be listed", async () => {
    const ports: TerminalPorts = {
      list: () =>
        Promise.resolve({
          error: { kind: "unavailable", message: "hc is not running" },
        }),
      kill: () => Promise.reject(new Error("kill must not run")),
      remove: () => Promise.reject(new Error("remove must not run")),
    };

    const outcome = await stopPanes({
      terminals: ports,
      store: memoryStore().store,
      now: clock,
    });

    expect(outcome).toEqual({
      refused: "cannot list the agent panes: hc is not running",
    });
  });
});

describe("stopPanes names the pane that cannot be stopped", () => {
  it("names the pane and its cause, and keeps the panes stopped before it", async () => {
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      { kill: "t2" },
    );
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
    });

    expect(outcome).toMatchObject({
      stopped: [expect.objectContaining({ name: "issue-1" })],
      failed: {
        pane: expect.objectContaining({ terminal: "t2", name: "issue-2" }),
        cause: "hc refused to kill t2",
      },
    });
    expect(memory.writes.map((record) => record.panes[0]?.terminal)).toEqual([
      "t1",
    ]);
    expect(terminals.removed).toEqual(["t1"]);
  });

  it("records a killed pane even when its removal fails, and names the removal cause", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {
      remove: "t1",
    });
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
    });

    expect(terminals.killed).toEqual(["t1"]);
    expect(memory.writes).toHaveLength(1);
    expect(outcome).toMatchObject({
      stopped: [expect.objectContaining({ terminal: "t1" })],
      failed: {
        pane: expect.objectContaining({ terminal: "t1" }),
        cause: "hc kept t1 (kill it again)",
      },
    });
  });
});
