import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  endOnHc,
  settleEnded,
  type SessionRegistry,
} from "../session/index.js";
import type { RunResult, Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { HarnessCli, HarnessCliError, type PaneEnds } from "./harness-cli.js";

// ADR 0098: endOnHc and settleEnded are other units, so they are mocked here; the session domain's specs assert
// what they do, and the integration spec closes a pane through both and reads it back through the tick.
vi.mock("../session/index.js", () => ({
  endOnHc: vi.fn(),
  settleEnded: vi.fn(),
}));

const PANE = "idea-0042-writer";
const NOW = new Date("2026-12-01T01:00:00.000Z");

let calls: { command: string; args: string[] }[];
let runner: Runner;
let stderr: ReturnType<typeof vi.fn<(text: string) => void>>;
let ends: PaneEnds;

beforeEach(() => {
  vi.resetAllMocks();
  calls = [];
  runner = {
    run: (command, args): Promise<RunResult> => {
      calls.push({ command, args: [...args] });
      return Promise.resolve({ stdout: "", stderr: "", code: 0 });
    },
  };
  stderr = vi.fn<(text: string) => void>();
  ends = {
    registry: { read: vi.fn() } as unknown as SessionRegistry,
    terminals: {} as Terminals,
    stderr,
    clock: { now: () => NOW, sleep: () => Promise.resolve() },
  };
});

/** The filesystem a close never writes to: a spawn's brief is the only file HarnessCli writes. */
const FILES = { writeFile: vi.fn() };

const harnessCli = () => new HarnessCli(runner, "/repo", ends, FILES);

describe("HarnessCli.close ends a pane through endOnHc", () => {
  it("calls endOnHc with its terminals, its registry and the pane's name", async () => {
    vi.mocked(endOnHc).mockResolvedValue("ended");

    await harnessCli().close(PANE);

    expect(endOnHc).toHaveBeenCalledExactlyOnceWith(
      ends.terminals,
      ends.registry,
      PANE,
      expect.any(Function),
    );
    expect(calls).toEqual([]);
  });

  it("writes no ledger event: close runs no harness, gh or session command", async () => {
    vi.mocked(endOnHc).mockResolvedValue("ended");

    await harnessCli().close(PANE);

    expect(calls).toEqual([]);
  });

  it("writes the line endOnHc reports for a pane it leaves alone to the caller's stderr", async () => {
    vi.mocked(endOnHc).mockImplementation(async (_t, _r, _n, write) => {
      write("left alone\n");
      return "left";
    });

    await harnessCli().close(PANE);

    expect(stderr).toHaveBeenCalledExactlyOnceWith("left alone\n");
  });

  it("settles the pane closed once endOnHc has ended it, through the registry and the clock", async () => {
    vi.mocked(endOnHc).mockResolvedValue("ended");

    await harnessCli().close(PANE);

    expect(settleEnded).toHaveBeenCalledExactlyOnceWith(
      ends.registry,
      ends.clock,
      PANE,
    );
  });

  it("does not settle a pane closed when endOnHc left it alone, since another session's pane is still live", async () => {
    vi.mocked(endOnHc).mockResolvedValue("left");

    await harnessCli().close(PANE);

    expect(settleEnded).not.toHaveBeenCalled();
  });

  it("does not settle the pane closed when endOnHc refuses to end it", async () => {
    vi.mocked(endOnHc).mockResolvedValue({
      error: `The terminal for ${PANE} was not ended: hc is down`,
    });

    await expect(harnessCli().close(PANE)).rejects.toThrow(HarnessCliError);

    expect(settleEnded).not.toHaveBeenCalled();
  });

  it("refuses an endOnHc refusal with the pane's name, hc's message and the fix", async () => {
    vi.mocked(endOnHc).mockResolvedValue({
      error: `The terminal for ${PANE} was not ended: hc is down`,
    });
    const closing = new HarnessCli(runner, "/repo", ends, {
      writeFile: vi.fn(),
    }).close(PANE);

    await expect(closing).rejects.toThrow(HarnessCliError);
    await expect(closing).rejects.toThrow(
      /idea-0042-writer.*was not ended: hc is down\. Fix that, then rerun\./s,
    );
  });
});
