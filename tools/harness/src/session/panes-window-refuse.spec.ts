import { beforeEach, describe, expect, it, vi } from "vitest";
import { WINDOW_GRACE_MS, stopPanes } from "./panes-core.js";
import { causeOf, labelsOf, launchOf } from "./panes-launch.js";
import { windowRefusal } from "./panes-window-check.js";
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

vi.mock("./panes-window-check.js", () => ({
  windowRefusal: vi.fn(),
}));

function expectNothingDone(
  terminals: ReturnType<typeof fakeTerminals>,
  memory: ReturnType<typeof memoryStore>,
): void {
  expect(terminals.sent).toEqual([]);
  expect(terminals.waits).toEqual([]);
  expect(terminals.killed).toEqual([]);
  expect(memory.writes).toEqual([]);
}

beforeEach(() => {
  vi.mocked(launchOf).mockReset();
  vi.mocked(launchOf).mockReturnValue({ argv: SESSION_ARGV });
  vi.mocked(labelsOf).mockReset();
  vi.mocked(labelsOf).mockImplementation((labels) => labels);
  vi.mocked(causeOf).mockReset();
  vi.mocked(causeOf).mockImplementation((error) => error.error.message);
  vi.mocked(windowRefusal).mockReset();
});

describe("stopPanes with --window takes the window check's refusal before it sends anything", () => {
  it("returns the refusal the window check gives for a clock outside the window, and sends, waits, kills and records nothing", async () => {
    vi.mocked(windowRefusal).mockReturnValueOnce("refused outside the window");
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(windowRefusal).toHaveBeenCalledWith(
      { window: { weekday: "sunday", hourUtc: 3 } },
      clock(),
      WINDOW_GRACE_MS,
    );
    expect(outcome).toEqual({ refused: "refused outside the window" });
    expectNothingDone(terminals, memory);
    expect(memory.clears()).toBe(0);
  });

  it("passes an unreadable window to the window check, and sends, waits, kills and records nothing when it refuses", async () => {
    const unreadable = { unreadable: "the inventory file is missing" };
    vi.mocked(windowRefusal).mockReturnValueOnce("refused unreadable window");
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: true,
      rebootWindow: true,
      window: true,
      maintenance: () => Promise.resolve(unreadable),
    });

    expect(windowRefusal).toHaveBeenCalledWith(
      unreadable,
      windowClock(),
      WINDOW_GRACE_MS,
    );
    expect(outcome).toEqual({ refused: "refused unreadable window" });
    expectNothingDone(terminals, memory);
  });

  it("gives the window check no window when no reader is given, so a missing reader fails closed", async () => {
    vi.mocked(windowRefusal).mockReturnValueOnce("refused no window reader");
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: windowClock,
      consent: true,
      rebootWindow: true,
      window: true,
    });

    expect(windowRefusal).toHaveBeenCalledWith(
      undefined,
      windowClock(),
      WINDOW_GRACE_MS,
    );
    expect(outcome).toEqual({ refused: "refused no window reader" });
    expect(terminals.sent).toEqual([]);
    expect(terminals.killed).toEqual([]);
  });
});
