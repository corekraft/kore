import { beforeEach, describe, expect, it, vi } from "vitest";
import { stopPanes } from "./panes-core.js";
import { causeOf, labelsOf, launchOf } from "./panes-launch.js";
import {
  SESSION_ARGV,
  agentPane,
  clock,
  fakeTerminals,
  memoryStore,
} from "./panes-support.js";

vi.mock("./panes-launch.js", () => ({
  launchOf: vi.fn(),
  labelsOf: vi.fn(),
  causeOf: vi.fn(),
}));

vi.mock("./panes-window-check.js", () => ({
  windowRefusal: vi.fn(() => undefined),
}));

beforeEach(() => {
  vi.mocked(launchOf).mockReset();
  vi.mocked(launchOf).mockReturnValue({ argv: SESSION_ARGV });
  vi.mocked(labelsOf).mockReset();
  vi.mocked(labelsOf).mockImplementation((labels) => labels);
  vi.mocked(causeOf).mockReset();
  vi.mocked(causeOf).mockImplementation((error) => error.error.message);
});

describe("stopPanes never kills the terminal it is run from", () => {
  it("keeps the pane this command runs from, names it, and kills the others", async () => {
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2", undefined, "t1")],
      {},
      [],
      "t1",
    );
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
    });

    expect(terminals.killed).toEqual(["t2"]);
    expect(outcome).toMatchObject({
      stopped: [expect.objectContaining({ name: "issue-2" })],
      kept: [expect.objectContaining({ terminal: "t1", name: "issue-1" })],
    });
  });

  it("needs no consent when the only live agent pane is the one it runs from", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {}, [], "t1");
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: false,
    });

    expect(outcome).toMatchObject({ stopped: [], kept: [expect.anything()] });
    expect(terminals.killed).toEqual([]);
    expect(memory.writes).toEqual([]);
  });
});

describe("stopPanes names the fix when hc cannot finish a step", () => {
  it("names hc rm and the rerun when a killed pane cannot be removed", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {
      remove: "t1",
    });
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
    });

    expect(outcome).toMatchObject({
      failed: {
        pane: expect.objectContaining({ terminal: "t1" }),
        cause: expect.stringContaining("hc rm t1"),
      },
    });
    expect(outcome).toMatchObject({
      failed: { cause: expect.stringContaining("harness panes restart") },
    });
  });

  it("names a fix when hc cannot list the agent panes", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {
      list: true,
    });
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
    });

    expect(outcome).toEqual({
      refused: expect.stringContaining("rerun harness panes stop"),
    });
    expect(terminals.killed).toEqual([]);
  });
});
