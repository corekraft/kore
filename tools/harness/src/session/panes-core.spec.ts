import { beforeEach, describe, expect, it, vi } from "vitest";
import { restartPanes, type RestartPorts } from "./panes-core.js";
import { causeOf, labelsOf, launchOf } from "./panes-launch.js";
import { panesOf } from "./panes-live.js";
import { STOP_RECORD_VERSION } from "./panes-record.js";
import { paneOf, readOf, restartWith, stopWith } from "./panes-core-support.js";
import {
  SESSION_ARGV,
  STOPPED_AT,
  agentPane,
  fakeTerminals,
  memoryStore,
  recordOf,
} from "./panes-support.js";

vi.mock("./panes-launch.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./panes-launch.js")>()),
  causeOf: vi.fn(),
  labelsOf: vi.fn(),
  launchOf: vi.fn(),
}));

vi.mock("./panes-record.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./panes-record.js")>()),
  fileStopStore: vi.fn(),
  parseStopRecord: vi.fn(),
  stopRecordPath: vi.fn(),
}));

vi.mock("./panes-live.js", () => ({
  panesOf: vi.fn(),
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

describe("stopPanes refuses to stop anything it cannot confirm", () => {
  it("stops nothing and writes nothing until consent is given, naming each live pane", async () => {
    vi.mocked(panesOf).mockReturnValue([
      paneOf("issue-1", "t1"),
      paneOf("issue-2", "t2"),
    ]);
    const log: string[] = [];
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      {},
      log,
    );
    const memory = memoryStore({ state: "absent" }, log);

    const outcome = await stopWith(terminals, memory, false);

    expect(outcome).toEqual({
      refused: expect.stringMatching(
        /issue-1 \(t1\), issue-2 \(t2\).*nothing was stopped/,
      ),
    });
    expect(log).toEqual([]);
    expect(memory.writes).toEqual([]);
  });

  it("refuses without touching a terminal when the stop record cannot be read", async () => {
    const terminals = fakeTerminals([agentPane("t1", "issue-1")]);
    const memory = memoryStore({
      state: "unreadable",
      error: "the stop record is not JSON",
    });

    expect(await stopWith(terminals, memory)).toEqual({
      refused: "the stop record is not JSON",
    });
    expect(terminals.killed).toEqual([]);
  });
});

describe("stopPanes never stops the terminal it runs in", () => {
  it("keeps the terminal the stop runs in, and stops the other panes", async () => {
    vi.mocked(panesOf).mockReturnValue([
      paneOf("issue-1", "t1"),
      paneOf("issue-self", "me"),
    ]);
    const terminals = fakeTerminals(
      [
        agentPane("t1", "issue-1", undefined, "me"),
        agentPane("me", "issue-self"),
      ],
      {},
      [],
      "me",
    );

    const outcome = await stopWith(terminals, memoryStore());

    expect(outcome).toMatchObject({
      stopped: [{ terminal: "t1" }],
      kept: [{ terminal: "me" }],
    });
    expect(terminals.killed).toEqual(["t1"]);
  });
});

describe("stopPanes records each pane before it kills it", () => {
  it("writes the record, then kills and removes each pane, in order", async () => {
    vi.mocked(panesOf).mockReturnValue([
      paneOf("issue-1", "t1"),
      paneOf("issue-2", "t2"),
    ]);
    const log: string[] = [];
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      {},
      log,
    );
    const memory = memoryStore({ state: "absent" }, log);

    await stopWith(terminals, memory);

    expect(log).toEqual([
      "write:1",
      "kill:t1",
      "remove:t1",
      "write:2",
      "kill:t2",
      "remove:t2",
    ]);
    expect(memory.writes[0]).toMatchObject({ panes: [{ name: "issue-1" }] });
    expect(memory.writes[1]).toMatchObject({
      version: STOP_RECORD_VERSION,
      stoppedAt: STOPPED_AT,
      panes: [{ name: "issue-1" }, { name: "issue-2" }],
    });
  });

  it("adds the panes it stops to those an earlier record still lists", async () => {
    vi.mocked(panesOf).mockReturnValue([paneOf("issue-2", "t2")]);
    const terminals = fakeTerminals([agentPane("t2", "issue-2")]);
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-0"]),
    });

    await stopWith(terminals, memory);

    expect(memory.writes[0]).toMatchObject({
      panes: [{ name: "issue-0" }, { name: "issue-2" }],
    });
  });
});

describe("stopPanes reports the pane it cannot stop and keeps the record honest", () => {
  it("stops at a pane it cannot kill, restores the record to before it, and names the cause", async () => {
    vi.mocked(panesOf).mockReturnValue([
      paneOf("issue-1", "t1"),
      paneOf("issue-2", "t2"),
    ]);
    const terminals = fakeTerminals(
      [agentPane("t1", "issue-1"), agentPane("t2", "issue-2")],
      { kill: "t2" },
    );
    const memory = memoryStore();

    const outcome = await stopWith(terminals, memory);

    expect(outcome).toMatchObject({
      stopped: [{ terminal: "t1" }],
      failed: { pane: { terminal: "t2" }, cause: "hc refused to kill t2" },
    });
    expect(memory.current()).toMatchObject({
      state: "read",
      record: { panes: [{ name: "issue-1" }] },
    });
    expect(terminals.removed).toEqual(["t1"]);
  });

  it("keeps a killed pane recorded, and says how to remove its terminal when removal fails", async () => {
    vi.mocked(panesOf).mockReturnValue([paneOf("issue-1", "t1")]);
    const terminals = fakeTerminals([agentPane("t1", "issue-1")], {
      remove: "t1",
    });
    const memory = memoryStore();

    const outcome = await stopWith(terminals, memory);

    expect(outcome).toMatchObject({
      stopped: [{ terminal: "t1" }],
      failed: {
        pane: { terminal: "t1" },
        cause: expect.stringContaining(
          "hc rm t1, then rerun harness panes restart",
        ),
      },
    });
    expect(memory.current()).toMatchObject({
      state: "read",
      record: { panes: [{ name: "issue-1" }] },
    });
  });
});

describe("restartPanes starts the recorded panes in order", () => {
  it("relaunches each pane in recorded order, rebinds its name, and clears the record once all have started", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2"]),
    });
    const relaunch = vi
      .fn<RestartPorts["relaunch"]>()
      .mockResolvedValueOnce({ ok: true, terminal: "n1" })
      .mockResolvedValueOnce({ ok: true, terminal: "n2" });
    const { ports, rebind } = restartWith(memory.store, relaunch);

    const outcome = await restartPanes(ports);

    expect(outcome).toMatchObject({
      started: [{ name: "issue-1" }, { name: "issue-2" }],
      remaining: [],
    });
    expect(relaunch.mock.calls.map(([pane]) => pane.name)).toEqual([
      "issue-1",
      "issue-2",
    ]);
    expect(rebind.mock.calls).toEqual([
      ["issue-1", "n1"],
      ["issue-2", "n2"],
    ]);
    expect(memory.current()).toEqual({ state: "absent" });
  });

  it("starts a child under its parent's new terminal", async () => {
    const memory = memoryStore(
      readOf(
        paneOf("issue-1", "t1"),
        paneOf("issue-2", "t2", { parent: "t1" }),
      ),
    );
    const relaunch = vi
      .fn<RestartPorts["relaunch"]>()
      .mockResolvedValueOnce({ ok: true, terminal: "n1" })
      .mockResolvedValueOnce({ ok: true, terminal: "n2" });
    const { ports } = restartWith(memory.store, relaunch);

    await restartPanes(ports);

    expect(relaunch).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ name: "issue-1" }),
      undefined,
    );
    expect(relaunch).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ name: "issue-2" }),
      "n1",
    );
  });
});

describe("restartPanes keeps what it cannot start in the record", () => {
  it("leaves a manual pane for the operator, unrelaunched, and keeps it in the record", async () => {
    const manual = paneOf("issue-manual", "t9", {
      launch: { manual: "its launch sets GH_TOKEN, a secret-named variable" },
    });
    const memory = memoryStore(readOf(paneOf("issue-1", "t1"), manual));
    const relaunch = vi
      .fn<RestartPorts["relaunch"]>()
      .mockResolvedValueOnce({ ok: true, terminal: "n1" });
    const { ports } = restartWith(memory.store, relaunch);

    expect(await restartPanes(ports)).toMatchObject({
      started: [{ name: "issue-1" }],
      manual: [{ name: "issue-manual" }],
      remaining: [{ name: "issue-manual" }],
    });
    expect(relaunch).toHaveBeenCalledTimes(1);
    expect(memory.current()).toMatchObject({
      state: "read",
      record: { panes: [{ name: "issue-manual" }] },
    });
  });

  it("keeps the panes it did not start after a failure, and starts none past it", async () => {
    const memory = memoryStore({
      state: "read",
      record: recordOf(["issue-1", "issue-2", "issue-3"]),
    });
    const relaunch = vi
      .fn<RestartPorts["relaunch"]>()
      .mockResolvedValueOnce({ ok: true, terminal: "n1" })
      .mockResolvedValueOnce({ ok: false, cause: "hc refused to launch" });
    const { ports } = restartWith(memory.store, relaunch);

    expect(await restartPanes(ports)).toMatchObject({
      started: [{ name: "issue-1" }],
      failed: { pane: { name: "issue-2" }, cause: "hc refused to launch" },
      remaining: [{ name: "issue-2" }, { name: "issue-3" }],
    });
    expect(relaunch).toHaveBeenCalledTimes(2);
    expect(memory.current()).toMatchObject({
      state: "read",
      record: { panes: [{ name: "issue-2" }, { name: "issue-3" }] },
    });
  });
});
