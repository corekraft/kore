import { describe, expect, it, vi } from "vitest";
import type { Terminal, Terminals } from "../terminal/index.js";
import { stopPanes } from "./panes-core.js";
import { relaunchOn } from "./panes-launch.js";
import { paneOf } from "./panes-core-support.js";
import {
  agentPane,
  clock,
  fakeTerminals,
  memoryStore,
  openWindow,
  windowClock,
} from "./panes-support.js";

const FLAG = "kernel-reboot-in-window";

const liveTerminal = (id: string): Terminal => ({
  id,
  state: "live",
  labels: { "kore-session": "issue-1" },
  cwd: "/repo/.claude/worktrees/issue-1",
});

const noGet: Terminals["get"] = () =>
  Promise.resolve({ error: { kind: "not-found", message: "no terminal" } });

function runSpy() {
  const calls: unknown[] = [];
  const run: Terminals["run"] = (spec) => {
    calls.push(spec);
    return Promise.resolve({ id: "t9" });
  };
  return { calls, run };
}

describe("with kernel-reboot-in-window off, the window stop refuses and names the flag", () => {
  it("refuses before it sends, waits, kills or records anything", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: true,
      window: true,
      rebootWindow: false,
      maintenance: openWindow,
    });

    expect(outcome).toEqual({ refused: expect.stringContaining(FLAG) });
    expect(terminals.sent).toEqual([]);
    expect(terminals.waits).toEqual([]);
    expect(terminals.killed).toEqual([]);
    expect(memory.writes).toEqual([]);
  });

  it("does not read the window inventory when the flag is off", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);
    const memory = memoryStore();
    const maintenance = vi.fn(openWindow);

    await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: true,
      window: true,
      rebootWindow: false,
      maintenance,
    });

    expect(maintenance).not.toHaveBeenCalled();
  });
});

describe("with kernel-reboot-in-window off, stop behaves as it does on main", () => {
  it("stops another session's pane when consent is given, as main does", async () => {
    const terminals = fakeTerminals([
      agentPane("t1", "issue-1", undefined, "other-session"),
    ]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      rebootWindow: false,
    });

    expect(outcome).toMatchObject({
      stopped: [{ terminal: "t1", name: "issue-1" }],
    });
    expect(terminals.killed).toEqual(["t1"]);
  });

  it("refuses another session's pane without consent, with main's consent message and no foreign-pane wording", async () => {
    const terminals = fakeTerminals([
      agentPane("t1", "issue-1", undefined, "other-session"),
    ]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: false,
      rebootWindow: false,
    });

    expect(outcome).toEqual({
      refused:
        "stop would stop issue-1 (t1); nothing was stopped. Rerun with --yes to stop them",
    });
    expect(terminals.killed).toEqual([]);
  });

  it("stops the pane without asking whether it was created by this session, as main does", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      rebootWindow: false,
    });

    expect(outcome).toMatchObject({ stopped: [{ terminal: "t1" }] });
    expect(terminals.killed).toEqual(["t1"]);
  });
});

describe("with kernel-reboot-in-window off, restart starts a recorded pane as main does", () => {
  it("runs the recorded launch even when a live terminal already holds the name", async () => {
    const spy = runSpy();
    const relaunch = relaunchOn({
      run: spy.run,
      get: noGet,
      list: () => Promise.resolve([liveTerminal("t7")]),
    });

    expect(await relaunch(paneOf("issue-1", "t7"), undefined)).toEqual({
      ok: true,
      terminal: "t9",
    });
    expect(spy.calls).toHaveLength(1);
  });
});
