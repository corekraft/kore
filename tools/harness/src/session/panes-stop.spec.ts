import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Terminal } from "../terminal/index.js";
import { stopPanes } from "./panes-core.js";
import { causeOf, labelsOf, launchOf } from "./panes-launch.js";
import {
  SESSION_ARGV,
  agentPane,
  clock,
  fakeTerminals,
  memoryStore,
  recordOf,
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

const HOLDS_SECRET = {
  manual: "its launch sets GH_TOKEN, a secret-named variable",
};

describe("stopPanes stops the live agent panes, once consent is given", () => {
  it("records each pane before it kills it, then removes it", async () => {
    const log: string[] = [];
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      {},
      log,
    );
    const memory = memoryStore({ state: "absent" }, log);

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
    });

    expect(outcome).toEqual({
      stopped: [
        expect.objectContaining({ terminal: "t1", name: "issue-1" }),
        expect.objectContaining({ terminal: "t2", name: "issue-2" }),
      ],
      kept: [],
    });
    expect(log).toEqual([
      "write:1",
      "kill:t1",
      "remove:t1",
      "write:2",
      "kill:t2",
      "remove:t2",
    ]);
    expect(memory.writes.at(-1)?.stoppedAt).toBe("2026-12-03T02:00:00.000Z");
  });
});

describe("stopPanes records what restart needs to run each pane again", () => {
  it("records each pane's launch argv, so restart can run it again", async () => {
    vi.mocked(launchOf).mockReturnValueOnce({
      argv: ["node", "harness.mjs", "session", "exec"],
    });
    const terminals = fakeTerminals([
      agentPane("t1", "issue-1", ["node", "harness.mjs", "session", "exec"]),
    ]);
    const memory = memoryStore();

    await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
    });

    expect(memory.writes.at(-1)?.panes).toEqual([
      {
        terminal: "t1",
        name: "issue-1",
        cwd: "/repo/.claude/worktrees/issue-1",
        labels: { "kore-session": "issue-1" },
        launch: { argv: ["node", "harness.mjs", "session", "exec"] },
      },
    ]);
  });

  it("stops a pane whose launch holds a secret, but records no secret and marks it for a manual step", async () => {
    vi.mocked(launchOf).mockReturnValueOnce(HOLDS_SECRET);
    const terminals = fakeTerminals([agentPane("t1", "issue-1", SESSION_ARGV)]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
    });

    expect(outcome).toMatchObject({
      stopped: [expect.objectContaining({ name: "issue-1" })],
    });
    expect(terminals.killed).toEqual(["t1"]);
    const written = JSON.stringify(memory.writes.at(-1));
    expect(written).not.toContain("hunter2-not-real");
    expect(memory.writes.at(-1)?.panes[0]?.launch).toEqual({
      manual: expect.stringContaining("GH_TOKEN"),
    });
  });
});

describe("stopPanes finishes a stop that an earlier run began", () => {
  it("carries an earlier record forward and stops only the live panes that it does not list", async () => {
    const terminals = fakeTerminals([agentPane("t9", "issue-9")]);
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1"]),
    });

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
    });

    expect(outcome).toEqual({
      stopped: [expect.objectContaining({ terminal: "t9", name: "issue-9" })],
      kept: [],
    });
    expect(terminals.killed).toEqual(["t9"]);
    expect(memory.writes.at(-1)?.panes.map((pane) => pane.name)).toEqual([
      "issue-1",
      "issue-9",
    ]);
  });

  it("rolls a pane back out of the record when hc cannot kill it, and stops there", async () => {
    const terminals = fakeTerminals(
      [
        agentPane("t1", "issue-1"),
        agentPane("t2", "issue-2"),
        agentPane("t3", "issue-3"),
      ],
      { kill: "t2" },
    );
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: true,
    });

    expect(outcome).toMatchObject({
      stopped: [expect.objectContaining({ name: "issue-1" })],
      failed: {
        pane: expect.objectContaining({ name: "issue-2" }),
        cause: "hc refused to kill t2",
      },
    });
    expect(memory.writes.at(-1)?.panes.map((pane) => pane.name)).toEqual([
      "issue-1",
    ]);
    expect(terminals.killed).toEqual(["t1"]);
  });
});

describe("stopPanes tolerates a pane that is already gone", () => {
  it("treats a pane that is already gone when it is killed as stopped", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {
      killMissing: "t1",
    });

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memoryStore().store,
      now: clock,
      consent: true,
    });

    expect(outcome).toEqual({
      stopped: [expect.objectContaining({ name: "issue-1" })],
      kept: [],
    });
    expect(terminals.removed).toEqual(["t1"]);
  });
});

describe("stopPanes ignores what is not a live agent pane", () => {
  it("leaves finished terminals and terminals without a session label alone", async () => {
    const finished: Terminal = {
      id: "t5",
      state: "finished",
      labels: { "kore-session": "issue-5" },
      cwd: "/repo",
    };
    const unlabelled: Terminal = {
      id: "t6",
      state: "live",
      labels: {},
      cwd: "/repo",
    };
    const terminals = fakeTerminals([finished, unlabelled]);

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memoryStore().store,
      now: clock,
      consent: true,
    });

    expect(outcome).toEqual({ stopped: [], kept: [] });
    expect(terminals.killed).toEqual([]);
  });
});

describe("stopPanes refuses without consent, and stops nothing", () => {
  it("names each live agent pane and asks for --yes, with nothing killed or written", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);
    const memory = memoryStore();

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memory.store,
      now: clock,
      consent: false,
    });

    expect(outcome).toEqual({
      refused: expect.stringMatching(/issue-1[\s\S]*--yes/),
    });
    expect(terminals.killed).toEqual([]);
    expect(memory.writes).toEqual([]);
  });

  it("needs no consent when no agent pane is live", async () => {
    const outcome = await stopPanes({
      terminals: fakeTerminals([]).ports,
      store: memoryStore().store,
      now: clock,
      consent: false,
    });

    expect(outcome).toEqual({ stopped: [], kept: [] });
  });
});

describe("stopPanes refuses to stop on a record or a read it cannot trust", () => {
  it("refuses with the repair step while the record cannot be read, and kills nothing", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);

    const outcome = await stopPanes({
      terminals: terminals.ports,
      store: memoryStore({
        state: "unreadable",
        error:
          "the stop record is not JSON (/repo/stop.json): inspect the file, then repair it or remove it",
      }).store,
      now: clock,
      consent: true,
    });

    expect(outcome).toEqual({
      refused:
        "the stop record is not JSON (/repo/stop.json): inspect the file, then repair it or remove it",
    });
    expect(terminals.killed).toEqual([]);
  });
});
