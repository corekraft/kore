import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSystem, Runner } from "../runtime/index.js";
import { briefArgs, type SessionRegistry } from "../session/index.js";
import type { Terminals } from "../terminal/index.js";
import { HarnessCli, type PaneEnds } from "./harness-cli.js";
import type { RetroPane } from "./retro-launch.js";

// ADR 0098: briefArgs writes the brief file and is another unit, so it is mocked here; what is asserted is what
// HarnessCli hands it and what session spawn receives back. The runner and the file system are the stand-ins.
vi.mock("../session/index.js", () => ({
  briefArgs: vi.fn(),
  endOnHc: vi.fn(),
}));

const ROOT = "/repo";
const LIMIT = 128 * 1024;
const LONG = "x".repeat(200_000);
const FILE = `${ROOT}/.kore/brief/w-1.task.md`;
const FS = { writeFile: vi.fn() } as unknown as FileSystem;

function paneEnds(): PaneEnds {
  return {
    registry: {} as SessionRegistry,
    terminals: {} as Terminals,
    stderr: vi.fn<(text: string) => void>(),
    clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
  };
}

function setup() {
  const calls: { command: string; args: string[] }[] = [];
  const runner: Runner = {
    run: (command, args) => {
      calls.push({ command, args: [...args] });
      return Promise.resolve({ stdout: "", stderr: "", code: 0 });
    },
  };
  return { cli: new HarnessCli(runner, ROOT, FS, paneEnds()), calls };
}

function argvBytes(calls: { args: string[] }[]): number[] {
  return calls.flatMap((call) =>
    call.args.map((arg) => Buffer.byteLength(arg)),
  );
}

beforeEach(() => {
  vi.mocked(briefArgs).mockReset();
});

describe("HarnessCli spawn hands a brief to session spawn through briefArgs", () => {
  it("passes a brief under the limit inline, as briefArgs returns it", async () => {
    vi.mocked(briefArgs).mockResolvedValue(["--brief", "b"]);
    const { cli, calls } = setup();

    await cli.spawn({ role: "writer", name: "w-1", brief: "b", issue: 7 });

    expect(briefArgs).toHaveBeenCalledExactlyOnceWith(FS, ROOT, "w-1", "b");
    expect(calls[0]?.args).toEqual(
      expect.arrayContaining(["--brief", "b", "--no-wait"]),
    );
  });

  it("gives a 200000-byte brief to session spawn as --brief-file, with no argv element over 128 KiB", async () => {
    vi.mocked(briefArgs).mockResolvedValue(["--brief-file", FILE]);
    const { cli, calls } = setup();

    await cli.spawn({ role: "writer", name: "w-1", brief: LONG, issue: 7 });

    expect(briefArgs).toHaveBeenCalledExactlyOnceWith(FS, ROOT, "w-1", LONG);
    expect(calls[0]?.args).toEqual(
      expect.arrayContaining(["--brief-file", FILE, "--no-wait"]),
    );
    expect(calls[0]?.args).not.toContain("--brief");
    expect(calls[0]?.args).not.toContain(LONG);
    expect(argvBytes(calls).every((bytes) => bytes <= LIMIT)).toBe(true);
  });
});

describe("HarnessCli spawnRetro hands the retro brief to session spawn through briefArgs", () => {
  const pane: Omit<RetroPane, "brief"> = {
    role: "reader",
    name: "w-1",
    model: "claude-sonnet-5-5",
    effort: "high",
    reason: "why",
  };

  it("passes a brief under the limit inline, as briefArgs returns it", async () => {
    vi.mocked(briefArgs).mockResolvedValue(["--brief", "b"]);
    const { cli, calls } = setup();

    await cli.spawnRetro({ ...pane, brief: "b" });

    expect(briefArgs).toHaveBeenCalledExactlyOnceWith(FS, ROOT, "w-1", "b");
    expect(calls[0]?.args).toEqual(
      expect.arrayContaining(["--brief", "b", "--no-wait"]),
    );
  });

  it("gives a 200000-byte brief to session spawn as --brief-file, with no argv element over 128 KiB", async () => {
    vi.mocked(briefArgs).mockResolvedValue(["--brief-file", FILE]);
    const { cli, calls } = setup();

    await cli.spawnRetro({ ...pane, brief: LONG });

    expect(briefArgs).toHaveBeenCalledExactlyOnceWith(FS, ROOT, "w-1", LONG);
    expect(calls[0]?.args).toEqual(
      expect.arrayContaining(["--brief-file", FILE, "--no-wait"]),
    );
    expect(calls[0]?.args).not.toContain("--brief");
    expect(calls[0]?.args).not.toContain(LONG);
    expect(argvBytes(calls).every((bytes) => bytes <= LIMIT)).toBe(true);
  });
});
