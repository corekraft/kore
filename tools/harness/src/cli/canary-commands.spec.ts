import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  canaryReport,
  loadCanaryExclusions,
  type CanaryReport,
} from "../canary/index.js";
import { CommandError, type FileSystem } from "../runtime/index.js";
import { fakeContext } from "./command-support.js";
import { canaryCommands } from "./canary-commands.js";

vi.mock("../canary/index.js", () => ({
  canaryReport: vi.fn(),
  loadCanaryExclusions: vi.fn(),
}));

const REPORT: CanaryReport = {
  context: "kore-vps",
  from: "2026-12-06",
  to: "2026-12-06",
  days: [],
  exclusions: [],
  unreadable: [],
  duplicates: [],
};

const report = canaryCommands["report"]!;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(canaryReport).mockResolvedValue(REPORT);
});

function contextWithFileSystem(options: Record<string, string>) {
  const found = fakeContext({ options });
  const fs = {
    writeFile: vi.fn(),
    createFile: vi.fn(),
    appendFile: vi.fn(),
    remove: vi.fn(),
  };
  found.deps.fs = fs as unknown as FileSystem;
  return { context: found.context, fs, out: found.out, err: found.err };
}

describe("harness canary report", () => {
  it("prints the report as one JSON object and exits 0", async () => {
    const found = fakeContext({
      options: { context: "kore-vps", from: "2026-12-06" },
    });
    const code = await report.run(found.context);
    expect(code).toBe(0);
    expect(found.out()).toBe(`${JSON.stringify(REPORT)}\n`);
  });

  it("passes the flags and the clock's current time to the report", async () => {
    const found = fakeContext({
      options: { context: "kore-vps", from: "2026-12-06", to: "2026-12-07" },
    });
    await report.run(found.context);
    expect(canaryReport).toHaveBeenCalledWith(
      { context: "kore-vps", from: "2026-12-06", to: "2026-12-07" },
      expect.objectContaining({
        runner: found.deps.runner,
        now: found.deps.clock.now(),
      }),
    );
  });

  it("gives the report a reader of the declared exclusions, from the file system and the repository root", async () => {
    const { context, fs } = contextWithFileSystem({
      context: "kore-vps",
      from: "2026-12-06",
    });
    vi.mocked(loadCanaryExclusions).mockResolvedValue([]);
    await report.run(context);
    const [, ports] = vi.mocked(canaryReport).mock.calls[0]!;
    await ports.exclusions();
    expect(loadCanaryExclusions).toHaveBeenCalledWith(fs, "/repo");
  });

  it("passes no --to when it is left out, so the report reads the single day", async () => {
    const found = fakeContext({
      options: { context: "kore-vps", from: "2026-12-06" },
    });
    await report.run(found.context);
    expect(canaryReport).toHaveBeenCalledWith(
      { context: "kore-vps", from: "2026-12-06", to: undefined },
      expect.anything(),
    );
  });

  it("writes no file: every mutating file call stays uncalled", async () => {
    const { context, fs } = contextWithFileSystem({
      context: "kore-vps",
      from: "2026-12-06",
    });
    await report.run(context);
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(fs.createFile).not.toHaveBeenCalled();
    expect(fs.appendFile).not.toHaveBeenCalled();
    expect(fs.remove).not.toHaveBeenCalled();
  });

  it("lets a refusal from the report reach the CLI as a command error", async () => {
    vi.mocked(canaryReport).mockRejectedValue(
      new CommandError("--from must be a day in the form yyyy-mm-dd."),
    );
    const found = fakeContext({
      options: { context: "kore-vps", from: "06-12-2026" },
    });
    await expect(report.run(found.context)).rejects.toThrow(CommandError);
    expect(found.out()).toBe("");
  });
});
