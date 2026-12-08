import { beforeEach, describe, expect, it, vi } from "vitest";
import { WINDOW_GRACE_MS, WINDOW_NOTICE, stopPanes } from "./panes-core.js";
import { causeOf, labelsOf, launchOf } from "./panes-launch.js";
import {
  SESSION_ARGV,
  agentPane,
  clock,
  fakeTerminals,
  memoryStore,
  openWindow,
  windowClock,
} from "./panes-support.js";

vi.mock("./panes-window-check.js", () => ({
  windowRefusal: vi.fn(() => undefined),
}));

vi.mock("./panes-launch.js", () => ({
  launchOf: vi.fn(),
  labelsOf: vi.fn(),
  causeOf: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(launchOf).mockReset();
  vi.mocked(launchOf).mockReturnValue({ argv: SESSION_ARGV });
  vi.mocked(labelsOf).mockReset();
  vi.mocked(labelsOf).mockImplementation((labels) => labels);
  vi.mocked(causeOf).mockReset();
  vi.mocked(causeOf).mockImplementation((error) => error.error.message);
});

describe("stopPanes in the scheduled window tells each live pane first", () => {
  it("sends every live pane the same one-line notice before it waits for or stops any pane", async () => {
    const log: string[] = [];
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      {},
      log,
      "t0",
    );
    const memory = memoryStore({ state: "absent" }, log);

    await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(terminals.sent).toEqual([
      { id: "t1", text: WINDOW_NOTICE },
      { id: "t2", text: WINDOW_NOTICE },
    ]);
    expect(WINDOW_NOTICE).not.toMatch(/[\r\n]/);
    expect(log.slice(0, 4)).toEqual([
      "send:t1",
      "send:t2",
      "wait:t1",
      "wait:t2",
    ]);
    expect(log.indexOf("wait:t2")).toBeLessThan(log.indexOf("kill:t1"));
  });

  it("needs no --yes in the window, because the window is the consent", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(outcome).toMatchObject({
      stopped: [expect.objectContaining({ name: "issue-1" })],
    });
    expect(terminals.killed).toEqual(["t1"]);
  });
});

describe("stopPanes in the scheduled window waits one grace period from one deadline", () => {
  it("waits the fixed grace period on each live pane, from one deadline", async () => {
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      {},
      [],
      "t0",
    );
    const memory = memoryStore();

    await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(WINDOW_GRACE_MS).toBeGreaterThan(0);
    expect(terminals.waits).toEqual([
      { id: "t1", timeoutMs: WINDOW_GRACE_MS },
      { id: "t2", timeoutMs: WINDOW_GRACE_MS },
    ]);
  });
});

describe("stopPanes in the scheduled window stops only the panes still live after the grace period", () => {
  it("stops each pane still live, records it before it kills it, and leaves out a pane that finished", async () => {
    const log: string[] = [];
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      { finishing: ["t1"] },
      log,
      "t0",
    );
    const memory = memoryStore({ state: "absent" }, log);

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(outcome).toEqual({
      stopped: [expect.objectContaining({ terminal: "t2", name: "issue-2" })],
      kept: [],
      notified: [
        expect.objectContaining({ name: "issue-1" }),
        expect.objectContaining({ name: "issue-2" }),
      ],
      finished: [expect.objectContaining({ name: "issue-1" })],
    });
    expect(terminals.killed).toEqual(["t2"]);
    expect(memory.writes.at(-1)?.panes.map((pane) => pane.name)).toEqual([
      "issue-2",
    ]);
    expect(log.indexOf("write:1")).toBeLessThan(log.indexOf("kill:t2"));
  });
});

describe("stopPanes in the scheduled window fails the call when it cannot finish", () => {
  it("fails the call at a pane that will not stop, names its cause, and rolls its record back", async () => {
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1")],
      { kill: "t1" },
      [],
      "t0",
    );
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(outcome).toMatchObject({
      stopped: [],
      failed: {
        pane: expect.objectContaining({ name: "issue-1" }),
        cause: expect.stringContaining("hc refused to kill t1"),
      },
    });
    expect(memory.current()).toEqual({ state: "absent" });
  });

  it("refuses to stop anything when a notice cannot be sent, and names the pane", async () => {
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      { send: "t2" },
      [],
      "t0",
    );
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(outcome).toMatchObject({
      stopped: [],
      failed: { pane: expect.objectContaining({ name: "issue-2" }) },
    });
    expect(terminals.killed).toEqual([]);
    expect(memory.writes).toEqual([]);
  });
});

describe("stopPanes outside the window stops only the panes its session created", () => {
  it("refuses, names the pane another session created, and stops nothing", async () => {
    const terminals = fakeTerminals(
      [
        agentPane("t0", "main"),
        agentPane("t1", "issue-1"),
        agentPane("t2", "issue-2", undefined, "t9"),
      ],
      {},
      [],
      "t0",
    );
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      rebootWindow: true,
    });

    expect(outcome).toEqual({
      refused: expect.stringContaining("issue-2"),
    });
    expect(outcome).toEqual({
      refused: expect.stringContaining("--window"),
    });
    expect(terminals.killed).toEqual([]);
    expect(terminals.sent).toEqual([]);
    expect(memory.writes).toEqual([]);
  });

  it("stops the panes its session created once consent is given, and keeps its own terminal", async () => {
    const terminals = fakeTerminals(
      [agentPane("t0", "main"), agentPane("t1", "issue-1")],
      {},
      [],
      "t0",
    );
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      rebootWindow: true,
    });

    expect(outcome).toMatchObject({
      stopped: [expect.objectContaining({ terminal: "t1", name: "issue-1" })],
      kept: [expect.objectContaining({ terminal: "t0", name: "main" })],
    });
    expect(terminals.killed).toEqual(["t1"]);
    expect(terminals.sent).toEqual([]);
    expect(terminals.waits).toEqual([]);
  });

  it("stops no pane from a process with no terminal of its own, outside the window", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, []);
    terminals.ports.self = () => undefined;
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      rebootWindow: true,
    });

    expect(outcome).toEqual({
      refused: expect.stringContaining("issue-1"),
    });
    expect(terminals.killed).toEqual([]);
  });
});
