import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import type { Terminal, TerminalError, Terminals } from "../terminal/index.js";
import { hcMessage } from "./backend.js";
import { closeOnHc } from "./close-hc.js";
import { endedItsTurn, writesNoFile } from "./close-read-only.js";
import {
  asRegistry,
  fakeDeps,
  fakeRegistry,
  type FakeDeps,
  type FakeRegistry,
} from "./deps-support.js";
import { recordTerminalEvent } from "./hc-ledger.js";
import type { SessionRecord } from "./registry.js";

vi.mock("./hc-ledger.js", () => ({ recordTerminalEvent: vi.fn() }));
vi.mock("./backend.js", () => ({
  hcMessage: vi.fn((error: TerminalError) => error.error.message),
}));
vi.mock("./close-read-only.js", () => ({
  endedItsTurn: vi.fn(),
  writesNoFile: vi.fn(),
}));

const CLOSED_AT = "2026-01-02T03:04:05.000Z";
const WRITER: SessionRecord = {
  version: 1,
  backend: "hc",
  name: "image-trust-writer",
  paneId: "t2",
  terminal: "t2",
  model: "claude-sonnet-5-5",
  role: "writer",
  effort: "high",
  createdAt: CLOSED_AT,
};
const JUDGE: SessionRecord = {
  ...WRITER,
  name: "pr2129-landjudge",
  role: "judge",
};
const PANE: Terminal = {
  id: "t2",
  name: "pr2129-landjudge",
  parent: "t1",
  state: "live",
  labels: {},
  cwd: "/work/judge",
};

/** The four Terminals methods close uses, as test doubles: t1 is the caller, and t2 is the session's pane. */
const fakePorts = () => ({
  self: vi.fn((): string | undefined => "t1"),
  get: vi.fn((_id: string): Promise<Terminal | TerminalError> =>
    Promise.resolve(PANE),
  ),
  kill: vi.fn((_id: string): Promise<{ id: string }> =>
    Promise.resolve({ id: "t2" }),
  ),
  remove: vi.fn((_id: string): Promise<{ id: string }> =>
    Promise.resolve({ id: "t2" }),
  ),
});

let deps: FakeDeps;
let registry: FakeRegistry;
let terminals = fakePorts();
const recorded = vi.mocked(recordTerminalEvent);
const ended = vi.mocked(endedItsTurn);
const noFile = vi.mocked(writesNoFile);

/** Closes `record` through closeOnHc, with this spec's doubles for the deps, registry and terminals. */
const close = (record: SessionRecord) =>
  closeOnHc(
    deps as unknown as CliDeps,
    terminals as unknown as Terminals,
    asRegistry(registry),
    record,
  );

/** Makes the pane t2 read as `view` when close asks hc for it. */
const paneReads = (view: Partial<Terminal>): void => {
  terminals.get.mockResolvedValue({ ...PANE, ...view });
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(hcMessage).mockImplementation(
    (error: TerminalError) => error.error.message,
  );
  deps = fakeDeps();
  registry = fakeRegistry();
  registry.write.mockResolvedValue(undefined);
  recorded.mockResolvedValue(undefined);
  ended.mockReturnValue(false);
  noFile.mockReturnValue(false);
  terminals = fakePorts();
});

describe("closeOnHc closes a read-only pane whose terminal has ended its turn", () => {
  it("kills, writes the pane.closed event, removes the pane, and marks the record closed", async () => {
    noFile.mockReturnValue(true);
    ended.mockReturnValue(true);
    paneReads({ status: "done" });

    const result = await close(JUDGE);

    expect(result).toStrictEqual({ closedAt: CLOSED_AT });
    expect(terminals.kill).toHaveBeenCalledExactlyOnceWith("t2");
    expect(recorded).toHaveBeenCalledExactlyOnceWith(deps, {
      kind: "pane.closed",
      pane: "t2",
      agent: "pr2129-landjudge",
    });
    expect(terminals.remove).toHaveBeenCalledExactlyOnceWith("t2");
    expect(registry.write).toHaveBeenLastCalledWith({
      ...JUDGE,
      closeEventAt: CLOSED_AT,
      closedAt: CLOSED_AT,
    });
  });
});

describe("closeOnHc keeps the result gate for a writer and for a read-only pane not yet done", () => {
  it("refuses a writer with no recorded result, closing nothing, even when the gate for read-only panes would accept it", async () => {
    noFile.mockReturnValue(false);
    ended.mockReturnValue(true);
    paneReads({ status: "done" });

    const result = await close(WRITER);

    expect(result).toStrictEqual({
      error:
        "Session image-trust-writer has no recorded result, so terminal t2 stays open. Run `session wait image-trust-writer` first.",
    });
    expect(terminals.kill).not.toHaveBeenCalled();
    expect(terminals.remove).not.toHaveBeenCalled();
    expect(recorded).not.toHaveBeenCalled();
    expect(registry.write).not.toHaveBeenCalled();
  });

  it("refuses a read-only pane whose terminal has a status other than done, saying to close it again once done", async () => {
    noFile.mockReturnValue(true);
    ended.mockReturnValue(false);
    paneReads({ status: "working" });

    const result = await close(JUDGE);

    expect(result).toStrictEqual({
      error:
        "Session pr2129-landjudge (judge) has status working, not done, so terminal t2 stays open. Run session close pr2129-landjudge again once hc get t2 reports status done.",
    });
    expect(terminals.kill).not.toHaveBeenCalled();
    expect(recorded).not.toHaveBeenCalled();
    expect(registry.write).not.toHaveBeenCalled();
  });

  it("refuses a read-only pane whose terminal reports no status", async () => {
    noFile.mockReturnValue(true);
    ended.mockReturnValue(false);
    paneReads({});

    const result = await close(JUDGE);

    expect(result).toStrictEqual({
      error:
        "Session pr2129-landjudge (judge) has no status, not done, so terminal t2 stays open. Run session close pr2129-landjudge again once hc get t2 reports status done.",
    });
    expect(terminals.kill).not.toHaveBeenCalled();
  });
});

describe("closeOnHc refuses a read-only pane its caller did not spawn, before any result gate", () => {
  it("refuses a pane whose parent is not the caller, and kills nothing", async () => {
    noFile.mockReturnValue(true);
    ended.mockReturnValue(true);
    paneReads({ status: "done", parent: "t9" });

    const result = await close(JUDGE);

    expect(result).toStrictEqual({
      error:
        "Session pr2129-landjudge runs on terminal t2, whose parent is t9, not t1; only the terminal that spawned it may close it, so nothing was closed.",
    });
    expect(terminals.kill).not.toHaveBeenCalled();
    expect(registry.write).not.toHaveBeenCalled();
  });
});
