import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionRegistry } from "../session/index.js";
import type { FileSystem, RunResult, Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { HarnessCli, HarnessCliError, type PaneEnds } from "./harness-cli.js";

const FS = {} as FileSystem;
import { sendBackFor } from "./precheck-reason.js";

vi.mock("./precheck-reason.js");

const ENDS: PaneEnds = {
  registry: {} as SessionRegistry,
  terminals: {} as Terminals,
  stderr: vi.fn(),
  clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
};

function setup(answer: Partial<RunResult>) {
  const calls: { command: string; args: string[]; cwd?: string }[] = [];
  const runner: Runner = {
    run: (command, args, options) => {
      calls.push({
        command,
        args: [...args],
        ...(options?.cwd === undefined ? {} : { cwd: options.cwd }),
      });
      return Promise.resolve({ stdout: "", stderr: "", code: 0, ...answer });
    },
  };
  return { cli: new HarnessCli(runner, "/repo", FS, ENDS), calls };
}

const REPORT = { pr: 9, ok: false, declaration: { ok: false } };

describe("HarnessCli precheck", () => {
  beforeEach(() => {
    vi.mocked(sendBackFor).mockReset();
  });

  it("reads the precheck read-only as JSON and sends back with the reason and category the helper names", async () => {
    vi.mocked(sendBackFor).mockReturnValue({
      reason: "The precheck failed: ci: fail",
      category: "failed-check",
    });
    const { cli, calls } = setup({ code: 1, stdout: JSON.stringify(REPORT) });
    await expect(cli.precheck(9)).resolves.toEqual({
      sendBack: true,
      reason: "The precheck failed: ci: fail",
      category: "failed-check",
    });
    expect(calls).toEqual([
      {
        command: "node",
        args: ["skills/bin/harness.mjs", "judge", "precheck", "9", "--json"],
        cwd: "/repo",
      },
    ]);
    expect(vi.mocked(sendBackFor)).toHaveBeenCalledWith(REPORT);
  });

  it("lets the judge run when the helper names no reason", async () => {
    vi.mocked(sendBackFor).mockReturnValue(undefined);
    const { cli } = setup({ code: 1, stdout: JSON.stringify(REPORT) });
    await expect(cli.precheck(9)).resolves.toEqual({ sendBack: false });
  });

  it("fails, and sends nothing back, when the precheck could not run", async () => {
    const { cli } = setup({
      code: 1,
      stdout: "",
      stderr: "bundle behind origin/main",
    });
    await expect(cli.precheck(9)).rejects.toThrow(HarnessCliError);
    expect(vi.mocked(sendBackFor)).not.toHaveBeenCalled();
  });

  it("sends back through `judge send-back` with the reason and its category, which keys the event on the PR head", async () => {
    const { cli, calls } = setup({});
    await cli.sendBack(9, "The precheck failed: ci: fail", "failed-check");
    expect(calls).toEqual([
      {
        command: "node",
        args: [
          "skills/bin/harness.mjs",
          "judge",
          "send-back",
          "9",
          "--reason",
          "The precheck failed: ci: fail",
          "--category",
          "failed-check",
        ],
        cwd: "/repo",
      },
    ]);
  });
});

describe("HarnessCli precheck on the flag-off path", () => {
  beforeEach(() => {
    vi.mocked(sendBackFor).mockReset();
  });

  it("hands the helper a report with no pr field and does not refuse it, as before the light path", async () => {
    vi.mocked(sendBackFor).mockReturnValue({
      reason: "The precheck failed: review: fail",
      category: "failed-check",
    });
    const bare = { ok: false, declaration: { ok: true }, checks: {} };
    const { cli } = setup({ code: 1, stdout: JSON.stringify(bare) });
    await expect(cli.precheck(9)).resolves.toEqual({
      sendBack: true,
      reason: "The precheck failed: review: fail",
      category: "failed-check",
    });
    expect(vi.mocked(sendBackFor)).toHaveBeenCalledWith(bare);
  });
});
