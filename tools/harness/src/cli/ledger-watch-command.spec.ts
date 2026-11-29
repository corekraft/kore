import { beforeEach, describe, expect, it, vi } from "vitest";
import { followTerminals, type Ledger } from "../ledger/index.js";
import { terminalsFor } from "../session/index.js";
import { ctx } from "./ledger-command-support.js";
import { watchCommand, type OpenLedger } from "./ledger-watch-command.js";

// The follow and the adapter factory are doubles: their own specs cover them (ADR 0098).
vi.mock("../ledger/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../ledger/index.js")>()),
  followTerminals: vi.fn(),
}));
vi.mock("../session/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../session/index.js")>()),
  terminalsFor: vi.fn(),
}));

const LEDGER = { path: "/main/ledger" } as unknown as Ledger;
// The watch runs in its own terminal t9, which its owner t1 started; the owner is its parent.
const ADAPTER = { get: vi.fn(), self: vi.fn(), send: vi.fn() };

/** An opener that opens the ledger, as the ledger commands' own does. */
const opening: OpenLedger = vi.fn(async () => ({ ledger: LEDGER }));

beforeEach(() => {
  vi.mocked(terminalsFor).mockReturnValue(ADAPTER as never);
  ADAPTER.self.mockReturnValue("t9");
  ADAPTER.get.mockResolvedValue({ id: "t9", parent: "t1" });
  ADAPTER.send.mockResolvedValue({ id: "t1" });
});

describe("ledger watch: following hc", () => {
  it("follows hc's terminals into the opened ledger, through the shared adapter factory", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({ ok: true });
    const { context, deps } = ctx();
    expect(await watchCommand(opening).run(context)).toBe(0);
    expect(terminalsFor).toHaveBeenCalledWith(deps);
    expect(followTerminals).toHaveBeenCalledWith({
      ledger: LEDGER,
      terminals: ADAPTER,
      clock: deps.clock,
      log: expect.any(Function),
    });
  });

  it("writes what the follow logs to stderr, one line each", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({ ok: true });
    const { context, deps } = ctx();
    await watchCommand(opening).run(context);
    const { log } = vi.mocked(followTerminals).mock.calls[0]?.[0] ?? {};
    log?.("a skipped line");
    expect(deps.stderr).toHaveBeenCalledWith("a skipped line\n");
  });

  it("says in stdout that hc's stream ended, so the watch is started again, and exits 0", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({ ok: true });
    const { context, deps } = ctx();
    await watchCommand(opening).run(context);
    expect(deps.stdout).toHaveBeenCalledWith(
      "hc events ended: the ledger watch stopped; start it again to resume\n",
    );
  });

  it("names the failure on stderr and exits 1 when the follow fails", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({
      ok: false,
      message: "hc get failed",
    });
    const { context, deps } = ctx();
    expect(await watchCommand(opening).run(context)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith("hc get failed\n");
  });
});

describe("ledger watch: a watch that exits tells its owner why", () => {
  it("sends the reason to the owner's terminal through hc send, and still exits 1", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({
      ok: false,
      message: "hc get failed",
    });
    const { context } = ctx();
    expect(await watchCommand(opening).run(context)).toBe(1);
    expect(ADAPTER.send).toHaveBeenCalledWith(
      "t1",
      "ledger watch stopped: hc get failed; start it again with harness ledger watch",
    );
  });

  it("tells the owner when hc's stream ended cleanly, so it can start the watch again", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({ ok: true });
    const { context } = ctx();
    expect(await watchCommand(opening).run(context)).toBe(0);
    expect(ADAPTER.send).toHaveBeenCalledWith(
      "t1",
      "ledger watch stopped: hc's event stream ended cleanly; start it again with harness ledger watch",
    );
  });

  it("tells the owner the reason on one line, whatever line breaks it holds", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({
      ok: false,
      message: "ended with exit code 1:\nno hc",
    });
    const { context } = ctx();
    await watchCommand(opening).run(context);
    expect(ADAPTER.send.mock.calls[0]?.[1]).toContain("exit code 1: no hc;");
  });

  it("reports a follow that throws, then rethrows the error", async () => {
    vi.mocked(followTerminals).mockRejectedValueOnce(new Error("EACCES"));
    const { context } = ctx();
    await expect(watchCommand(opening).run(context)).rejects.toThrow("EACCES");
    expect(ADAPTER.send).toHaveBeenCalledWith(
      "t1",
      "ledger watch stopped: EACCES; start it again with harness ledger watch",
    );
  });
});

describe("ledger watch: a watch with no one to tell", () => {
  it("names on stderr a report the owner's terminal did not take", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({
      ok: false,
      message: "hc get failed",
    });
    ADAPTER.send.mockResolvedValueOnce({
      error: { kind: "not-found", message: "no terminal t1" },
    });
    const { context, deps } = ctx();
    expect(await watchCommand(opening).run(context)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "could not tell t1 that the ledger watch stopped: no terminal t1\n",
    );
  });

  it("tells no one when the watch runs outside an hc terminal, and still says why on stderr", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({
      ok: false,
      message: "hc get failed",
    });
    ADAPTER.self.mockReturnValueOnce(undefined);
    const { context, deps } = ctx();
    expect(await watchCommand(opening).run(context)).toBe(1);
    expect(ADAPTER.send).not.toHaveBeenCalled();
    expect(deps.stderr).toHaveBeenCalledWith("hc get failed\n");
  });

  it("tells no one when the watch has no owner, a terminal with no parent", async () => {
    vi.mocked(followTerminals).mockResolvedValueOnce({
      ok: false,
      message: "hc get failed",
    });
    ADAPTER.get.mockResolvedValueOnce({ id: "t9" });
    const { context } = ctx();
    await watchCommand(opening).run(context);
    expect(ADAPTER.send).not.toHaveBeenCalled();
  });
});

describe("ledger watch: a ledger that will not open", () => {
  it("names the opener's message on stderr, and follows nothing", async () => {
    const refused: OpenLedger = vi.fn(async () => ({
      error: "no ledger root",
    }));
    const { context, deps } = ctx();
    expect(await watchCommand(refused).run(context)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith("no ledger root\n");
    expect(followTerminals).not.toHaveBeenCalled();
  });
});
