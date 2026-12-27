import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { BundleBuild, type BundleBuildPorts } from "./bundle-build.js";

const WT = "/work/review-bundle-line";
const SCRATCH = "/tmp/harness-bundle-1";
const HEAD = "aaaa111122223333444455556666777788889999";
const BASE = "bbbb111122223333444455556666777788889999";
const ADD_MESSAGE = `git worktree failed in ${WT}: fatal: locked. Run \`git worktree prune\`, then rerun \`harness bundle build --worktree ${WT}\`.`;

function runnerFailing(
  failing: (command: string, args: readonly string[]) => RunResult | undefined,
): { run: Runner["run"] } {
  const replies: Record<string, string> = {
    "rev-parse --show-toplevel": `${WT}\n`,
    "rev-parse HEAD": `${HEAD}\n`,
    "merge-base HEAD origin/main": `${BASE}\n`,
  };
  return {
    run: vi.fn<Runner["run"]>((command, args) =>
      Promise.resolve(
        failing(command, args) ?? {
          code: 0,
          stdout: command === "git" ? (replies[args.join(" ")] ?? "") : "",
          stderr: "",
        },
      ),
    ),
  };
}

function addFails(
  command: string,
  args: readonly string[],
): RunResult | undefined {
  if (command === "git" && args[0] === "worktree" && args[1] === "add") {
    return { code: 1, stdout: "", stderr: "fatal: locked" };
  }
  return undefined;
}

function failureOf(run: Promise<unknown>): Promise<string> {
  return run.then(
    () => "built",
    (error: Error) => error.message,
  );
}

function builder(
  runner: { run: Runner["run"] },
  overrides: Partial<BundleBuildPorts> = {},
) {
  return new BundleBuild({
    runner,
    env: {},
    scratch: () => Promise.resolve(SCRATCH),
    discard: () => Promise.resolve(),
    stdout: () => undefined,
    ...overrides,
  });
}

describe("BundleBuild's failures name what exists and what to do", () => {
  it("names the merge base and the registry check when npm cannot install the merge base's harness", async () => {
    const npm = (command: string): RunResult | undefined =>
      command === "npm"
        ? { code: 1, stdout: "", stderr: "ERR! network" }
        : undefined;

    const failure = await failureOf(builder(runnerFailing(npm)).run(WT));
    expect(failure).toBe(
      `The harness of the merge base ${BASE} did not build: ERR! network. Check that npm can reach its registry, then rerun \`harness bundle build --worktree ${WT}\`.`,
    );
  });

  it("says the harness of main does not build, with the error, and says to report it to owner-main, when the node build step fails", async () => {
    const node = (command: string): RunResult | undefined =>
      command === "node"
        ? { code: 1, stdout: "", stderr: "Could not resolve esbuild" }
        : undefined;
    const failure = await failureOf(builder(runnerFailing(node)).run(WT));
    expect(failure).toBe(
      `The harness of main at ${BASE} does not build: Could not resolve esbuild. Fix the cause shown, then rerun \`harness bundle build --worktree ${WT}\`. Report this to owner-main with this error.`,
    );
  });

  it("names the exit code, not an empty detail, when a command fails with no stderr", async () => {
    const silentNpm = (command: string): RunResult | undefined =>
      command === "npm" ? { code: 2, stdout: "", stderr: "" } : undefined;

    await expect(builder(runnerFailing(silentNpm)).run(WT)).rejects.toThrow(
      `The harness of the merge base ${BASE} did not build: exit code 2. Check that npm can reach its registry`,
    );
    await expect(
      builder(runnerFailing(() => ({ code: 3, stdout: "", stderr: "" }))).run(
        WT,
      ),
    ).rejects.toThrow(`git rev-parse failed in ${WT}: exit code 3. Check`);
  });

  it("names git worktree prune, and not the scratch folder, when git cannot add the scratch checkout", async () => {
    await expect(builder(runnerFailing(addFails)).run(WT)).rejects.toThrow(
      ADD_MESSAGE,
    );
  });

  it("keeps git's add error, not the error of discarding the scratch folder, and prints the discard error", async () => {
    const stdout = vi.fn<(text: string) => void>();
    const discard = () => Promise.reject(new Error("EPERM: permission denied"));

    await expect(
      builder(runnerFailing(addFails), { discard, stdout }).run(WT),
    ).rejects.toThrow(ADD_MESSAGE);
    expect(stdout).toHaveBeenCalledWith(
      `The scratch folder ${SCRATCH} was left behind, since it could not be removed: EPERM: permission denied. Remove it, then rerun \`harness bundle build --worktree ${WT}\`.\n`,
    );
  });

  it("names the scratch folder that could not be made, and what to check, and does not pass the system error on raw", async () => {
    const scratch = () =>
      Promise.reject(new Error("ENOSPC: no space left on device"));

    await expect(
      builder(
        runnerFailing(() => undefined),
        { scratch },
      ).run(WT),
    ).rejects.toThrow(
      `Could not make the scratch folder for the build: ENOSPC: no space left on device. Check that the temporary folder is writable, then rerun \`harness bundle build --worktree ${WT}\`.`,
    );
  });
});
