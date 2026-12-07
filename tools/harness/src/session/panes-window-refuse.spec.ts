import { beforeEach, describe, expect, it, vi } from "vitest";
import { stopPanes } from "./panes-core.js";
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

describe("stopPanes with --window refuses before it sends anything unless the clock is inside the window", () => {
  it("refuses outside the window, naming the window, and sends, waits, kills and records nothing", async () => {
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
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
      window: true,
      maintenance: openWindow,
    });

    expect(outcome).toEqual({
      refused: expect.stringContaining("sunday at hour 3 UTC"),
    });
    expect(terminals.sent).toEqual([]);
    expect(terminals.waits).toEqual([]);
    expect(terminals.killed).toEqual([]);
    expect(memory.writes).toEqual([]);
    expect(memory.clears()).toBe(0);
  });

  it("refuses when the window cannot be read, and sends, waits, kills and records nothing", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: true,
      window: true,
      maintenance: () =>
        Promise.resolve({ unreadable: "the inventory file is missing" }),
    });

    expect(outcome).toEqual({
      refused: expect.stringContaining("the inventory file is missing"),
    });
    expect(terminals.sent).toEqual([]);
    expect(terminals.waits).toEqual([]);
    expect(terminals.killed).toEqual([]);
    expect(memory.writes).toEqual([]);
  });

  it("refuses when no window reader is given, so a missing reader fails closed", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: true,
      window: true,
    });

    expect(outcome).toEqual({
      refused: expect.stringContaining("cannot be read"),
    });
    expect(terminals.sent).toEqual([]);
    expect(terminals.killed).toEqual([]);
  });
});
