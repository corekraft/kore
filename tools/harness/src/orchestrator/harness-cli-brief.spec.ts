import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import type { SessionRegistry } from "../session/index.js";
import { HarnessCli, type PaneEnds } from "./harness-cli.js";

// A brief over the inline limit reaches session spawn as a file named by --brief-file, never as one argv element over
// the kernel's limit (#3037). The file is written under the checkout's .kore/brief, where the spawn reads it.

vi.mock("../session/index.js", async () => ({
  briefFlags: (
    await vi.importActual<typeof import("../session/index.js")>(
      "../session/index.js",
    )
  ).briefFlags,
  endOnHc: vi.fn(),
}));

const BIG = "b".repeat(200_000);
const FILE = "/repo/.kore/brief/j-judge.task.md";

function setup() {
  const calls: { command: string; args: string[]; cwd?: string }[] = [];
  const writes: { path: string; text: string }[] = [];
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
    writeFile: (path: string, text: string) => {
      writes.push({ path, text });
      return Promise.resolve();
    },
  };
  const ends: PaneEnds = {
    registry: {} as SessionRegistry,
    terminals: {} as Terminals,
    stderr: vi.fn<(text: string) => void>(),
    clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
  };
  return { cli: new HarnessCli(runner, "/repo", ends, fs), calls, writes };
}

describe("HarnessCli.spawn hands an oversized brief to session spawn as --brief-file (#3037)", () => {
  it("writes the brief and spawns with --brief-file naming the file, never --brief", async () => {
    const { cli, calls, writes } = setup();

    await cli.spawn({ role: "judge", name: "j-judge", brief: BIG, issue: 1 });

    expect(writes).toEqual([{ path: FILE, text: BIG }]);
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

describe("HarnessCli.spawnRetro hands an oversized brief to session spawn as --brief-file (#3037)", () => {
  it("writes the retro brief and spawns the pane with --brief-file, its model, effort and reason", async () => {
    const { cli, calls, writes } = setup();

    await cli.spawnRetro({
      role: "reader",
      name: "retro-20261115-0930",
      model: "claude-sonnet-5-5",
      effort: "high",
      reason: "why",
      brief: BIG,
    });

    expect(writes).toEqual([
      { path: "/repo/.kore/brief/retro-20261115-0930.task.md", text: BIG },
    ]);
    expect(calls[0]?.args).toEqual([
      "skills/bin/harness.mjs",
      "session",
      "spawn",
      "--role",
      "reader",
      "--name",
      "retro-20261115-0930",
      "--brief-file",
      "/repo/.kore/brief/retro-20261115-0930.task.md",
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
