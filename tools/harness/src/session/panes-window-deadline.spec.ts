import { beforeEach, describe, expect, it, vi } from "vitest";
import { WINDOW_GRACE_MS, stopPanes } from "./panes-core.js";
import { causeOf, labelsOf, launchOf } from "./panes-launch.js";
import {
  SESSION_ARGV,
  agentPane,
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

function advancingClock(start: string) {
  let at = Date.parse(start);
  return {
    now: () => new Date(at).toISOString(),
    spend: (ms: number) => {
      at += ms;
    },
  };
}

describe("stopPanes in the scheduled window spends one grace period across every pane", () => {
  it("leaves the next pane no wait once a wait has used the whole grace period, and still stops it", async () => {
    const clockAt = advancingClock(windowClock());
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      {},
      [],
      "t0",
    );
    const waitOn = terminals.ports.wait;
    terminals.ports.wait = (target, timeoutMs) => {
      clockAt.spend(timeoutMs);
      return waitOn(target, timeoutMs);
    };
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clockAt.now,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(terminals.waits).toEqual([{ id: "t1", timeoutMs: WINDOW_GRACE_MS }]);
    expect(terminals.killed).toEqual(["t1", "t2"]);
    expect(outcome).toMatchObject({
      stopped: [
        expect.objectContaining({ name: "issue-1" }),
        expect.objectContaining({ name: "issue-2" }),
      ],
    });
  });

  it("gives the next pane only the time left of the grace period after a partial wait", async () => {
    const clockAt = advancingClock(windowClock());
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      {},
      [],
      "t0",
    );
    const waitOn = terminals.ports.wait;
    terminals.ports.wait = (target, timeoutMs) => {
      clockAt.spend(120_000);
      return waitOn(target, timeoutMs);
    };
    const memory = memoryStore();

    await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clockAt.now,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(terminals.waits).toEqual([
      { id: "t1", timeoutMs: WINDOW_GRACE_MS },
      { id: "t2", timeoutMs: WINDOW_GRACE_MS - 120_000 },
    ]);
  });
});
