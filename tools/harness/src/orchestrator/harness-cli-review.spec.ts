import { describe, expect, it, vi } from "vitest";
import type { SessionRegistry } from "../session/index.js";
import type { FileSystem, Runner } from "../runtime/index.js";
import type { Terminals } from "../terminal/index.js";
import { HarnessCli, HarnessCliError, type PaneEnds } from "./harness-cli.js";

const FS = {} as FileSystem;

const ENDS: PaneEnds = {
  registry: {} as SessionRegistry,
  terminals: {} as Terminals,
  stderr: vi.fn(),
  clock: { now: () => new Date(0), sleep: () => Promise.resolve() },
};

function cliWith(code: number, stderr = "") {
  const run = vi.fn<Runner["run"]>().mockResolvedValue({
    stdout: "",
    stderr,
    code,
  });
  return { cli: new HarnessCli({ run } as Runner, "/repo", FS, ENDS), run };
}

describe("HarnessCli review", () => {
  it("runs review run for the PR from the repository root", async () => {
    const { cli, run } = cliWith(0);
    await cli.review(9);
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "node",
      ["skills/bin/harness.mjs", "review", "run", "9"],
      { cwd: "/repo" },
    );
  });

  it("fails with the tool's message when the review posts no verdict", async () => {
    const { cli } = cliWith(1, "no VERDICT block");
    await expect(cli.review(9)).rejects.toThrow(HarnessCliError);
    await expect(cli.review(9)).rejects.toThrow(
      /review run 9.*no VERDICT block/,
    );
  });
});
