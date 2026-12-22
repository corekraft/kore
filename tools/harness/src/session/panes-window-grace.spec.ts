import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  WINDOW_GRACE_MS,
  WINDOW_NOTICE,
  stopPanes,
  type TerminalPorts,
} from "./panes-core.js";
import { causeOf, labelsOf, launchOf } from "./panes-launch.js";
import {
  SESSION_ARGV,
  agentPane,
  fakeTerminals,
  memoryStore,
  openWindow,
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

const START = Date.parse("2026-12-06T03:00:00.000Z");

function elapsedClock() {
  let elapsedMs = 0;
  return {
    now: () => new Date(START + elapsedMs).toISOString(),
    advance: (ms: number) => {
      elapsedMs += ms;
    },
    elapsedMs: () => elapsedMs,
  };
}

describe("stopPanes in the window waits out the whole grace period", () => {
  it("waits again for the rest of the grace period when a wait wakes early", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    const clock = elapsedClock();
    const wait = vi.fn<TerminalPorts["wait"]>(async (_target, timeoutMs) => {
      if (wait.mock.calls.length === 1) {
        clock.advance(60_000);
        return { error: { kind: "woke", message: "a message arrived" } };
      }
      clock.advance(timeoutMs);
      return { error: { kind: "timeout", message: "no finish" } };
    });
    terminals.ports.wait = wait;
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock.now,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(wait.mock.calls.map(([, timeoutMs]) => timeoutMs)).toEqual([
      WINDOW_GRACE_MS,
      WINDOW_GRACE_MS - 60_000,
    ]);
    expect(terminals.killed).toEqual(["t1"]);
    expect(outcome).toMatchObject({
      stopped: [expect.objectContaining({ name: "issue-1" })],
    });
  });

  it("fails the call and kills nothing when a wait fails for another reason", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    terminals.ports.wait = vi.fn<TerminalPorts["wait"]>(async () => ({
      error: { kind: "unavailable", message: "hc is not running" },
    }));
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: elapsedClock().now,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(outcome).toMatchObject({
      stopped: [],
      failed: {
        pane: expect.objectContaining({ name: "issue-1" }),
        cause: expect.stringContaining("hc is not running"),
      },
    });
    expect(terminals.killed).toEqual([]);
    expect(memory.writes).toEqual([]);
  });
});

describe("stopPanes in the window does not stop a pane it never noticed", () => {
  it("fails the call and kills nothing when a pane starts after the notice", async () => {
    const rows = [agentPane("t1", "issue-1")];
    const terminals = fakeTerminals(rows, {}, [], "t0");
    terminals.ports.wait = vi.fn<TerminalPorts["wait"]>(async () => {
      rows.push(agentPane("t2", "issue-2"));
      return {
        error: { kind: "timeout", message: "no finish before the deadline" },
      };
    });
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: elapsedClock().now,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(outcome).toMatchObject({
      stopped: [],
      failed: {
        pane: expect.objectContaining({ name: "issue-2" }),
        cause: expect.stringContaining("after the notice"),
      },
    });
    expect(terminals.killed).toEqual([]);
  });
});

describe("stopPanes in the window treats a pane gone at the notice as finished", () => {
  it("names a pane that is not found when it is noticed as finished, not as a failure", async () => {
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      {},
      [],
      "t0",
    );
    terminals.ports.send = vi.fn<TerminalPorts["send"]>(async (id) =>
      id === "t1"
        ? { error: { kind: "not-found", message: "no terminal t1" } }
        : { id },
    );
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: elapsedClock().now,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(outcome).toMatchObject({
      stopped: [expect.objectContaining({ name: "issue-2" })],
      finished: [expect.objectContaining({ name: "issue-1" })],
    });
    expect(outcome).not.toHaveProperty("failed");
    expect(terminals.killed).toEqual(["t2"]);
  });
});

describe("stopPanes outside the window names the outside-window fix", () => {
  it("says each pane's creator closes a pane another session made", async () => {
    const terminals = fakeTerminals(
      [agentPane("t2", "issue-2", undefined, "t9")],
      {},
      [],
      "t0",
    );
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: elapsedClock().now,
      consent: true,
      rebootWindow: true,
    });

    expect(outcome).toEqual({
      refused: expect.stringContaining("let each pane's creator close it"),
    });
    expect(terminals.killed).toEqual([]);
  });
});

describe("stopPanes in the window keeps the grace period when a wait ends early", () => {
  it("does not kill a pane that stays live before the grace period ends", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    const clock = elapsedClock();
    terminals.ports.wait = vi.fn<TerminalPorts["wait"]>(async () => ({
      finished: [agentPane("t1", "issue-1")],
    }));
    const killedAt: number[] = [];
    terminals.ports.kill = vi.fn<TerminalPorts["kill"]>(async (id) => {
      killedAt.push(clock.elapsedMs());
      return { id };
    });
    const memory = memoryStore();

    await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock.now,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
      pause: (ms) => {
        clock.advance(ms);
        return Promise.resolve();
      },
    });

    expect(killedAt).toEqual([expect.any(Number)]);
    expect(killedAt[0]).toBeGreaterThanOrEqual(WINDOW_GRACE_MS);
  });
});

describe("the window notice names its sender", () => {
  it("starts with a sender line, since no hc tag reaches a pane the wrapper stops", () => {
    expect(
      WINDOW_NOTICE.startsWith(
        "sender: a scheduled host reboot stop (harness panes stop --window",
      ),
    ).toBe(true);
  });
});

describe("stopPanes in the window fails closed when it cannot wait again", () => {
  it("fails the call and kills nothing when a wait ends while the pane is live and no pause is set", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t0");
    terminals.ports.wait = vi.fn<TerminalPorts["wait"]>(async () => ({
      finished: [agentPane("t1", "issue-1")],
    }));
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: elapsedClock().now,
      consent: false,
      rebootWindow: true,
      window: true,
      maintenance: openWindow,
    });

    expect(outcome).toMatchObject({
      stopped: [],
      failed: { pane: expect.objectContaining({ name: "issue-1" }) },
    });
    expect(terminals.killed).toEqual([]);
  });
});
