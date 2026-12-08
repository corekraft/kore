import { describe, expect, it, vi } from "vitest";
import { stopPanes } from "./panes-core.js";
import {
  agentPane,
  clock,
  fakeTerminals,
  memoryStore,
  openWindow,
  windowClock,
} from "./panes-support.js";

vi.mock("./panes-launch.js", () => ({
  causeOf: vi.fn(() => "cause"),
  labelsOf: vi.fn((labels: Record<string, string>) => labels),
  launchOf: vi.fn((argv: string[]) => ({ argv })),
}));

vi.mock("./panes-window-check.js", () => ({
  windowRefusal: vi.fn(() => undefined),
}));

const FLAG = "kernel-reboot-in-window";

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
