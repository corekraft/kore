import { beforeEach, describe, expect, it, vi } from "vitest";
import { endOnHc, type SessionRegistry } from "../session/index.js";
import type { RunResult, Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { HarnessCli, HarnessCliError, type PaneEnds } from "./harness-cli.js";

// ADR 0098: endOnHc is another unit, so it is mocked here; the session domain's spec asserts what it does.
vi.mock("../session/index.js", () => ({ endOnHc: vi.fn() }));

const PANE = "idea-0042-writer";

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
  };
});

describe("HarnessCli.close ends a pane through endOnHc", () => {
  it("calls endOnHc with its terminals, its registry and the pane's name, not session close", async () => {
    vi.mocked(endOnHc).mockResolvedValue(undefined);

    await new HarnessCli(runner, "/repo", ends).close(PANE);

    expect(endOnHc).toHaveBeenCalledExactlyOnceWith(
      ends.terminals,
      ends.registry,
      PANE,
      expect.any(Function),
    );
    expect(calls).toEqual([]);
  });

  it("writes no ledger event: close runs no harness, gh or session command", async () => {
    vi.mocked(endOnHc).mockResolvedValue(undefined);

    await new HarnessCli(runner, "/repo", ends).close(PANE);

    expect(calls).toEqual([]);
  });

  it("writes the line endOnHc reports for a pane it leaves alone to the caller's stderr", async () => {
    vi.mocked(endOnHc).mockImplementation(async (_t, _r, _n, write) => {
      write("left alone\n");
      return undefined;
    });

    await new HarnessCli(runner, "/repo", ends).close(PANE);

    expect(stderr).toHaveBeenCalledExactlyOnceWith("left alone\n");
  });

  it("refuses an endOnHc refusal with the pane's name, hc's message and the fix", async () => {
    vi.mocked(endOnHc).mockResolvedValue({
      error: `The terminal for ${PANE} was not ended: hc is down`,
    });
    const closing = new HarnessCli(runner, "/repo", ends).close(PANE);

    await expect(closing).rejects.toThrow(HarnessCliError);
    await expect(closing).rejects.toThrow(
      /idea-0042-writer.*was not ended: hc is down\. Fix that, then rerun\./s,
    );
  });
});
