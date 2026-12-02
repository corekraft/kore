import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { briefFlags, type SessionRegistry } from "../session/index.js";
import { HarnessCli, type PaneEnds } from "./harness-cli.js";

// HarnessCli hands a brief to session spawn through briefFlags, the session domain's helper that names an oversized
// brief's file with --brief-file (#3037). briefFlags is another unit, so it is stood in here; brief-argv.spec.ts
// asserts the file write and the byte limit. These specs assert that the flags it returns reach the spawn's argv.

vi.mock("../session/index.js", () => ({
  briefFlags: vi.fn(
    (_fs: unknown, _root: string, _name: string, brief: string) =>
      Promise.resolve(["--brief", brief]),
  ),
  endOnHc: vi.fn(),
}));

const BIG = "b".repeat(200_000);
const FILE = "/repo/.kore/brief/j-judge.task.md";

function setup() {
  const calls: { command: string; args: string[]; cwd?: string }[] = [];
  const runner: Runner = {
    run: (command, args, options) => {
      calls.push({
        command,
        args: [...args],
        ...(options?.cwd === undefined ? {} : { cwd: options.cwd }),
      });
      return Promise.resolve({ stdout: "", stderr: "", code: 0 });
    },
  };
  const fs = {
    writeFile: vi.fn<(path: string, text: string) => Promise<void>>(),
  };
  const ends: PaneEnds = {
    registry: {} as SessionRegistry,
    terminals: {} as Terminals,
    stderr: vi.fn<(text: string) => void>(),
    clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
  };
  return { cli: new HarnessCli(runner, "/repo", ends, fs), calls, fs };
}

describe("HarnessCli.spawn passes its brief through briefFlags and spawns with the flags it returns (#3037)", () => {
  it("asks briefFlags for the brief under the checkout and spawns with the --brief-file it returns", async () => {
    const { cli, calls, fs } = setup();
    vi.mocked(briefFlags).mockResolvedValueOnce(["--brief-file", FILE]);

    await cli.spawn({ role: "judge", name: "j-judge", brief: BIG, issue: 1 });

    expect(briefFlags).toHaveBeenCalledExactlyOnceWith(
      fs,
      "/repo",
      "j-judge",
      BIG,
    );
    expect(calls).toEqual([
      {
        command: "node",
        args: [
          "skills/bin/harness.mjs",
          "session",
          "spawn",
          "--role",
          "judge",
          "--name",
          "j-judge",
          "--brief-file",
          FILE,
          "--idea",
          "1",
          "--no-wait",
        ],
        cwd: "/repo",
      },
    ]);
  });
});

describe("HarnessCli.spawnRetro passes its retro brief through briefFlags (#3037)", () => {
  it("asks briefFlags for the retro pane's brief and spawns the pane with the flags it returns", async () => {
    const { cli, calls, fs } = setup();
    const retroFile = "/repo/.kore/brief/retro-20261115-0930.task.md";
    vi.mocked(briefFlags).mockResolvedValueOnce(["--brief-file", retroFile]);

    await cli.spawnRetro({
      role: "reader",
      name: "retro-20261115-0930",
      model: "claude-sonnet-5-5",
      effort: "high",
      reason: "why",
      brief: BIG,
    });

    expect(briefFlags).toHaveBeenCalledExactlyOnceWith(
      fs,
      "/repo",
      "retro-20261115-0930",
      BIG,
    );
    expect(calls[0]?.args).toEqual([
      "skills/bin/harness.mjs",
      "session",
      "spawn",
      "--role",
      "reader",
      "--name",
      "retro-20261115-0930",
      "--brief-file",
      retroFile,
      "--model",
      "claude-sonnet-5-5",
      "--effort",
      "high",
      "--reason",
      "why",
      "--no-wait",
    ]);
  });
});
