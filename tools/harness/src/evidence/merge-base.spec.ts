import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";
import { buildHarnessBundle } from "./bundle.js";
import { installDependencies, touchedPackages } from "./dependencies.js";
import { mergeBaseOf, runAtMergeBase } from "./merge-base.js";
import { testFilesOf, verdictOf } from "./proof.js";
import { FakeRunner, type FakeResponse } from "./write-support.js";

vi.mock("../judge/index.js", () => ({
  UPSTREAM_RULE: "judge-upstream-gate",
  JudgeError: class extends Error {},
}));
vi.mock("./bundle.js", () => ({
  HARNESS_PACKAGE: "tools/harness",
  buildHarnessBundle: vi.fn(),
}));
vi.mock("./checkout.js", () => ({
  addCheckout: vi.fn(),
  checkoutDir: vi.fn(),
  removeCheckout: vi.fn(),
  runCommands: vi.fn(),
}));
vi.mock("./dependencies.js", () => ({
  installDependencies: vi.fn(),
  touchedPackages: vi.fn(),
}));
vi.mock("./proof.js", () => ({
  testFilesOf: vi.fn(),
  verdictOf: vi.fn(),
}));

const SITE = { pr: 2195, root: "/repo" };
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE = "fedcba9876543210fedcba9876543210fedcba98";
const MERGE_BASE = "1111222233334444555566667777888899990000";
const DIR = "/repo/.kore/evidence/pr-2195-base-111122223333";
const PATHS = ["tools/harness/src/a.spec.ts", "tools/harness/src/a.ts"];
const TEST_ONLY = {
  paths: PATHS,
  setup: [],
  tests: ["npx vitest run a"],
};
const NONE = { paths: PATHS, setup: [], tests: [] };
const SETUP_THEN_TEST = {
  paths: PATHS,
  setup: ["npm ci --prefix tools/harness"],
  tests: ["npx vitest run a"],
};

const git = (
  name: string,
  result: { stdout?: string; code?: number; stderr?: string },
): FakeResponse => ({
  match: (command, args) => command === "git" && args[0] === name,
  result: { stdout: "", code: 0, ...result },
});

const gitCalls = (runner: FakeRunner, name: string) =>
  runner.calls.filter(
    (call) => call.command === "git" && call.args[0] === name,
  );

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(checkoutDir).mockReturnValue(DIR);
  vi.mocked(runCommands).mockResolvedValue([]);
  vi.mocked(testFilesOf).mockImplementation((paths) =>
    paths.filter((path) => path.endsWith(".spec.ts")),
  );
  vi.mocked(verdictOf).mockReturnValue("proves");
  vi.mocked(touchedPackages).mockReturnValue([]);
  vi.mocked(installDependencies).mockResolvedValue(undefined);
  vi.mocked(buildHarnessBundle).mockResolvedValue(undefined);
});

describe("mergeBaseOf reads the merge base of the head and the base commit", () => {
  it("returns the merge base git names, from the root", async () => {
    const runner = new FakeRunner([
      git("merge-base", { stdout: `${MERGE_BASE}\n` }),
    ]);
    expect(await mergeBaseOf(runner, SITE, HEAD, BASE)).toBe(MERGE_BASE);
    expect(runner.calls[0]).toMatchObject({
      command: "git",
      args: ["merge-base", HEAD, BASE],
      options: { cwd: "/repo" },
    });
  });

  it("refuses when gh gave no base commit, and runs no git", async () => {
    const runner = new FakeRunner([]);
    await expect(mergeBaseOf(runner, SITE, HEAD, undefined)).rejects.toThrow(
      /gh returned no base commit for PR #2195/,
    );
    expect(runner.calls).toEqual([]);
  });

  it("refuses, naming the fetch, when git cannot name a merge base", async () => {
    const runner = new FakeRunner([git("merge-base", { code: 1, stderr: "" })]);
    await expect(mergeBaseOf(runner, SITE, HEAD, BASE)).rejects.toThrow(
      `Cannot find the merge base of the head 0123456789ab and the base of PR #2195 in this checkout, so no named test ran. Fetch the PR's base branch into this checkout, then rerun harness pr evidence.`,
    );
  });

  it("refuses an empty answer from git even when git exits 0", async () => {
    const runner = new FakeRunner([git("merge-base", { stdout: "\n" })]);
    await expect(mergeBaseOf(runner, SITE, HEAD, BASE)).rejects.toBeInstanceOf(
      JudgeError,
    );
  });
});

describe("runAtMergeBase applies the changed test files at the merge base and runs the tests there", () => {
  it("lists the PR's added or changed paths, keeps its test files, and applies them from the head", async () => {
    const runner = new FakeRunner([
      git("diff", {
        stdout: "src/a.spec.ts\nsrc/a.ts\n",
      }),
    ]);
    vi.mocked(runCommands).mockResolvedValue([
      { command: "npx vitest run a", code: 1, output: "AssertionError\n" },
    ]);
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, TEST_ONLY);
    expect(testFilesOf).toHaveBeenCalledWith(["src/a.spec.ts", "src/a.ts"]);
    expect(gitCalls(runner, "diff")[0]?.args).toEqual([
      "diff",
      "--name-only",
      "--diff-filter=AM",
      MERGE_BASE,
      HEAD,
    ]);
    expect(gitCalls(runner, "checkout")[0]).toMatchObject({
      args: ["checkout", HEAD, "--", "src/a.spec.ts"],
      options: { cwd: DIR },
    });
  });

  it("adds the merge-base checkout before the tests run, and removes it after", async () => {
    const runner = new FakeRunner([git("diff", { stdout: "" })]);
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, TEST_ONLY);
    expect(addCheckout).toHaveBeenCalledWith(
      runner,
      SITE,
      DIR,
      MERGE_BASE,
      "merge base",
    );
    expect(runCommands).toHaveBeenCalledWith(runner, DIR, ["npx vitest run a"]);
    expect(removeCheckout).toHaveBeenCalledWith(runner, SITE, DIR);
  });

  it("applies no file when the PR changes no test file, so the tests run unchanged", async () => {
    const runner = new FakeRunner([git("diff", { stdout: "src/a.ts\n" })]);
    const proof = await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, NONE);
    expect(gitCalls(runner, "checkout")).toEqual([]);
    expect(proof).toEqual({ base: MERGE_BASE, applied: [], runs: [] });
  });
});

describe("runAtMergeBase returns each named test's run with the verdict its result proves", () => {
  it("returns each run with the verdict its result proves", async () => {
    vi.mocked(runCommands).mockResolvedValue([
      { command: "npx vitest run a", code: 0, output: "ok\n" },
    ]);
    vi.mocked(verdictOf).mockReturnValue("passes");
    const runner = new FakeRunner([git("diff", { stdout: "" })]);
    const proof = await runAtMergeBase(
      runner,
      SITE,
      HEAD,
      MERGE_BASE,
      TEST_ONLY,
    );
    expect(proof.runs).toEqual([
      {
        command: "npx vitest run a",
        code: 0,
        output: "ok\n",
        verdict: "passes",
      },
    ]);
  });
});

describe("runAtMergeBase installs the dependencies the PR's paths touch, as the head checkout does", () => {
  it("names the packages the PR's paths touch and installs them in the merge-base checkout", async () => {
    vi.mocked(touchedPackages).mockReturnValue(["tools/harness"]);
    const runner = new FakeRunner([git("diff", { stdout: "" })]);
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, TEST_ONLY);
    expect(touchedPackages).toHaveBeenCalledWith(PATHS);
    expect(installDependencies).toHaveBeenCalledWith(
      runner,
      DIR,
      2195,
      { label: "merge base", commit: MERGE_BASE },
      ["tools/harness"],
    );
  });

  it("installs after the test files are applied, and before the setup and the tests run", async () => {
    vi.mocked(touchedPackages).mockReturnValue(["tools/harness"]);
    const runner = new FakeRunner([git("diff", { stdout: "src/a.spec.ts\n" })]);
    let checkoutsAtInstall = 0;
    vi.mocked(installDependencies).mockImplementation(async () => {
      checkoutsAtInstall = gitCalls(runner, "checkout").length;
    });
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST);
    const installed =
      vi.mocked(installDependencies).mock.invocationCallOrder[0];
    const setup = vi.mocked(runCommands).mock.invocationCallOrder[0] ?? 0;
    expect(checkoutsAtInstall).toBe(1);
    expect(installed).toBeLessThan(setup);
  });

  it("refuses when an install fails, naming its cause, and runs no command but still removes the checkout", async () => {
    vi.mocked(installDependencies).mockRejectedValue(
      new JudgeError(
        "Cannot install the tools/harness dependencies in the checkout of PR #2195's head 0123456789ab",
      ),
    );
    const runner = new FakeRunner([git("diff", { stdout: "" })]);
    await expect(
      runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, TEST_ONLY),
    ).rejects.toThrow("Cannot install the tools/harness dependencies");
    expect(runCommands).not.toHaveBeenCalled();
    expect(removeCheckout).toHaveBeenCalledWith(runner, SITE, DIR);
  });
});

describe("runAtMergeBase builds the harness bundle in the merge-base checkout before the setup and the tests run", () => {
  it("builds the bundle in the merge-base checkout after the install, before the setup and the tests", async () => {
    vi.mocked(touchedPackages).mockReturnValue(["tools/harness"]);
    const runner = new FakeRunner([git("diff", { stdout: "" })]);
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST);
    const installed =
      vi.mocked(installDependencies).mock.invocationCallOrder[0] ?? 0;
    const built =
      vi.mocked(buildHarnessBundle).mock.invocationCallOrder[0] ?? 0;
    const setup = vi.mocked(runCommands).mock.invocationCallOrder[0] ?? 0;
    expect(buildHarnessBundle).toHaveBeenCalledWith(
      runner,
      DIR,
      2195,
      MERGE_BASE,
    );
    expect(installed).toBeLessThan(built);
    expect(built).toBeLessThan(setup);
  });

  it("installs tools/harness even when the PR touches no package, so the bundle can build", async () => {
    vi.mocked(touchedPackages).mockReturnValue([]);
    const runner = new FakeRunner([git("diff", { stdout: "" })]);
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, TEST_ONLY);
    expect(installDependencies).toHaveBeenCalledWith(
      runner,
      DIR,
      2195,
      { label: "merge base", commit: MERGE_BASE },
      ["tools/harness"],
    );
  });
});

describe("runAtMergeBase runs the --run setup at the merge base before the tests, and keeps no setup run", () => {
  it("runs each setup command in the merge-base checkout before the named tests, in order", async () => {
    const runner = new FakeRunner([git("diff", { stdout: "" })]);
    vi.mocked(runCommands).mockImplementation(async (_runner, _dir, commands) =>
      commands.map((command) => ({ command, code: 0, output: "ok\n" })),
    );
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST);
    expect(vi.mocked(runCommands).mock.calls).toEqual([
      [runner, DIR, ["npm ci --prefix tools/harness"]],
      [runner, DIR, ["npx vitest run a"]],
    ]);
  });

  it("keeps only the named tests' runs as the proof, not the setup's", async () => {
    const runner = new FakeRunner([git("diff", { stdout: "" })]);
    vi.mocked(runCommands).mockImplementation(async (_runner, _dir, commands) =>
      commands.map((command) => ({ command, code: 0, output: "ok\n" })),
    );
    const proof = await runAtMergeBase(
      runner,
      SITE,
      HEAD,
      MERGE_BASE,
      SETUP_THEN_TEST,
    );
    expect(proof.runs.map((run) => run.command)).toEqual(["npx vitest run a"]);
  });
});

describe("runAtMergeBase refuses what it cannot apply, and always removes its checkout", () => {
  it("refuses when git cannot list the PR's changed paths, before any checkout", async () => {
    const runner = new FakeRunner([
      git("diff", { code: 128, stderr: "bad revision" }),
    ]);
    await expect(
      runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, TEST_ONLY),
    ).rejects.toThrow("Cannot list the paths PR #2195 changes");
    expect(addCheckout).not.toHaveBeenCalled();
  });

  it("refuses when a test file cannot be applied, and still removes the checkout without running a test", async () => {
    const runner = new FakeRunner([
      git("diff", { stdout: "src/a.spec.ts\n" }),
      git("checkout", { code: 1, stderr: "pathspec did not match" }),
    ]);
    await expect(
      runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, TEST_ONLY),
    ).rejects.toThrow(/Cannot apply the test files of PR #2195/);
    expect(runCommands).not.toHaveBeenCalled();
    expect(removeCheckout).toHaveBeenCalledWith(runner, SITE, DIR);
  });
});
