import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import {
  CommandError,
  ProcessRunner,
  type ProcessRunnerOptions,
} from "./runner.js";
import { FakeChild, FakeWatchdog } from "./runner-fakes-support.js";
import type { Signal } from "./watchdog.js";

vi.mock("./watchdog.js", async () => ({
  Watchdog: (await import("./runner-fakes-support.js")).FakeWatchdog,
}));

const { liveGroups, killGroup } = vi.hoisted(() => ({
  liveGroups: {
    add: vi.fn<(pid: number) => void>(),
    delete: vi.fn<(pid: number) => void>(),
  },
  killGroup: vi.fn<(pid: number, signal: Signal) => void>(),
}));
vi.mock("./live-groups.js", () => ({ liveGroups, killGroup }));

let child: FakeChild;
let spawn: Mock<(...args: unknown[]) => FakeChild>;
let signalGroup: Mock<(pid: number, signal: Signal) => void>;

function runner(options: ProcessRunnerOptions = {}): ProcessRunner {
  return new ProcessRunner({
    spawn: spawn as unknown as NonNullable<ProcessRunnerOptions["spawn"]>,
    signalGroup,
    ...options,
  });
}

beforeEach(() => {
  FakeWatchdog.reset();
  child = new FakeChild();
  spawn = vi.fn<(...args: unknown[]) => FakeChild>(() => child);
  signalGroup = vi.fn<(pid: number, signal: Signal) => void>();
});

describe("ProcessRunner: binary input and output", () => {
  it("passes a Buffer given as inputBytes to the child's stdin unchanged", () => {
    const inputBytes = Buffer.from([0x1f, 0x8b, 0x00, 0xff]);

    void runner().run("tool", [], { inputBytes });

    expect(child.stdin.end).toHaveBeenCalledWith(inputBytes);
  });

  it("refuses a kubeconfig beside input bytes, and starts no process", async () => {
    await expect(
      runner().run("tool", [], {
        kubeconfig: "apiVersion: v1",
        inputBytes: Buffer.from([0x1f]),
      }),
    ).rejects.toThrow("a kubeconfig and stdin input cannot be combined");

    expect(spawn).not.toHaveBeenCalled();
  });

  it("returns the stdout bytes unchanged, with no text copy, when output is bytes", async () => {
    const result = runner().run("tool", [], { output: "bytes" });

    child.stdout.emit("data", Buffer.from([0x1f, 0x8b, 0xff]));
    child.emit("close", 0);

    await expect(result).resolves.toEqual({
      stdout: "",
      stdoutBytes: Buffer.from([0x1f, 0x8b, 0xff]),
      stderr: "",
      code: 0,
    });
  });

  it("keeps the output bytes out of a failed command's error", async () => {
    const result = runner().run("tool", [], { output: "bytes" });

    child.stdout.emit("data", Buffer.from("CREATE TABLE secret_rows"));
    child.emit("close", 1);

    const error = await result.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(CommandError);
    expect(String(error)).not.toContain("CREATE TABLE secret_rows");
    expect((error as CommandError).result).not.toHaveProperty("stdoutBytes");
  });
});
