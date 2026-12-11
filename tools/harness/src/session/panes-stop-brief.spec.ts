import { beforeEach, describe, expect, it, vi } from "vitest";
import { briefKeeper } from "./panes-brief.js";
import { stopPanes } from "./panes-core.js";
import { causeOf, labelsOf, launchOf } from "./panes-launch.js";
import type { PaneRef } from "./panes-record.js";
import {
  SESSION_ARGV,
  agentPane,
  clock,
  fakeTerminals,
  memoryStore,
} from "./panes-support.js";

vi.mock("./panes-brief.js", () => ({ briefKeeper: vi.fn() }));

vi.mock("./panes-launch.js", () => ({
  launchOf: vi.fn(),
  labelsOf: vi.fn(),
  causeOf: vi.fn(),
}));

vi.mock("./panes-window-check.js", () => ({
  windowRefusal: vi.fn(() => undefined),
}));

const KEPT_ARGV = [...SESSION_ARGV, "--name", "issue-1", "pointer"];
const writeBrief = () => Promise.resolve("/repo/.kore/brief/issue-1.md");

function keeperLogging(log: string[]) {
  return {
    keep: vi.fn((pane: PaneRef) => {
      log.push(`keep:${pane.name}`);
      return Promise.resolve({ ...pane, launch: { argv: KEPT_ARGV } });
    }),
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(launchOf).mockReturnValue({ argv: SESSION_ARGV });
  vi.mocked(labelsOf).mockImplementation((labels) => labels);
  vi.mocked(causeOf).mockImplementation((error) => error.error.message);
});

describe("stopPanes keeps each pane's brief before it records the pane", () => {
  it("keeps a pane before the stop record is written", async () => {
    const log: string[] = [];
    vi.mocked(briefKeeper).mockReturnValue(keeperLogging(log));
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, log);
    const memory = memoryStore({ state: "absent" }, log);

    await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      writeBrief,
    });

    expect(log.indexOf("keep:issue-1")).toBeLessThan(log.indexOf("write:1"));
  });

  it("records the pane that the keeper returns, so the record holds the argv it gives", async () => {
    vi.mocked(briefKeeper).mockReturnValue(keeperLogging([]));
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);
    const memory = memoryStore();

    await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
      writeBrief,
    });

    expect(memory.writes.at(-1)?.panes).toEqual([
      expect.objectContaining({ launch: { argv: KEPT_ARGV } }),
    ]);
  });

  it("hands the listing and the brief writer to the brief keeper", async () => {
    vi.mocked(briefKeeper).mockReturnValue(keeperLogging([]));
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);

    await stopPanes({
      terminals: terminals.ports,
      store: memoryStore().store,
      now: clock,
      consent: true,
      writeBrief,
    });

    expect(briefKeeper).toHaveBeenCalledExactlyOnceWith(
      [expect.objectContaining({ id: "t1" })],
      writeBrief,
    );
  });
});

describe("stopPanes keeps no brief for a stop it refuses, and still stops a pane the keeper cannot keep", () => {
  it("keeps no pane while the stop is refused for want of consent", async () => {
    const keeper = keeperLogging([]);
    vi.mocked(briefKeeper).mockReturnValue(keeper);
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memoryStore().store,
      now: clock,
      consent: false,
      writeBrief,
    });

    expect(outcome).toEqual({ refused: expect.any(String) });
    expect(keeper.keep).not.toHaveBeenCalled();
    expect(terminals.killed).toEqual([]);
  });

  it("still stops a pane whose brief the keeper cannot keep, and records the manual cause", async () => {
    vi.mocked(briefKeeper).mockReturnValue({
      keep: (pane) =>
        Promise.resolve({ ...pane, launch: { manual: "no brief file" } }),
    });
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memoryStore().store,
      now: clock,
      consent: true,
      writeBrief,
    });

    expect(terminals.killed).toEqual(["t1"]);
    expect(outcome).toEqual({
      stopped: [
        expect.objectContaining({ launch: { manual: "no brief file" } }),
      ],
      kept: [],
    });
  });
});
