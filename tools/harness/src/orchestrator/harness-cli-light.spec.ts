import { describe, expect, it, vi } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import { RootedMemoryFileSystem } from "../testing/index.js";
import { FakeTerminals } from "../terminal/index.js";
import { HarnessCli, type PaneEnds } from "./harness-cli.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

vi.mock("../session/index.js");
vi.mock("./precheck-reason.js");

const ENDS: PaneEnds = {
  registry: {
    read: () => Promise.resolve(undefined),
    write: () => Promise.resolve(),
  },
  terminals: new FakeTerminals(),
  stderr: vi.fn(),
  clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
};

function setup(answer: Partial<RunResult>) {
  const calls: { command: string; args: string[] }[] = [];
  const runner: Runner = {
    run: (command, args) => {
      calls.push({ command, args: [...args] });
      return Promise.resolve({ stdout: "", stderr: "", code: 0, ...answer });
    },
  };
  return {
    cli: new HarnessCli(
      runner,
      "/repo",
      new RootedMemoryFileSystem("/repo"),
      ENDS,
    ),
    calls,
  };
}

describe("HarnessCli light path", () => {
  it("answers true when the read-only precheck report marks the pull request light", async () => {
    const { cli, calls } = setup({
      stdout: JSON.stringify({
        pr: 9,
        ok: false,
        declaration: { ok: false },
        light: true,
      }),
    });
    await expect(cli.lightPath(9)).resolves.toBe(true);
    expect(calls).toEqual([
      {
        command: "node",
        args: ["skills/bin/harness.mjs", "judge", "precheck", "9", "--json"],
      },
    ]);
  });

  it("answers false when the precheck report puts the pull request on the full path", async () => {
    const { cli } = setup({
      stdout: JSON.stringify({
        pr: 9,
        ok: false,
        light: false,
        declaration: { ok: false },
        lightReasons: ["The safety pattern is `cluster`."],
      }),
    });
    await expect(cli.lightPath(9)).resolves.toBe(false);
  });

  it("answers false when the precheck report carries no light field", async () => {
    const { cli } = setup({
      stdout: JSON.stringify({ pr: 9, ok: false, declaration: { ok: false } }),
    });
    await expect(cli.lightPath(9)).resolves.toBe(false);
  });

  it("refuses output that is not a precheck report, and says the report is missing", async () => {
    const { cli } = setup({ stdout: JSON.stringify({ pr: 9 }) });
    await expect(cli.lightPath(9)).rejects.toThrow(
      "`harness judge precheck 9` printed no precheck report",
    );
  });
});
