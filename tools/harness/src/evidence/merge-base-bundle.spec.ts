import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";
import { installDependencies, touchedPackages } from "./dependencies.js";
import { runAtMergeBase } from "./merge-base.js";
import { testFilesOf, verdictOf } from "./proof.js";
import { FakeRunner, type FakeResponse } from "./write-support.js";

vi.mock("../judge/index.js", () => ({
  JudgeError: class extends Error {},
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
const MERGE_BASE = "1111222233334444555566667777888899990000";
const DIR = "/repo/.kore/evidence/pr-2195-base-111122223333";
const PATHS = ["tools/harness/src/a.spec.ts", "tools/harness/src/a.ts"];
const SETUP_THEN_TEST = {
  paths: PATHS,
  setup: ["npm ci --prefix tools/harness"],
  tests: ["npx vitest run a"],
};

const lockFileProbe = (present: boolean): FakeResponse => ({
  match: (command, args) => command === "git" && args[0] === "ls-tree",
  result: {
    stdout: present
      ? "100644 blob 0a1b2c\ttools/harness/package-lock.json\n"
      : "",
  },
});

const buildsIn = (runner: FakeRunner) =>
  runner.calls.filter(
    (call) =>
      call.command === "npm" &&
      call.args.join(" ") === "--prefix tools/harness run build" &&
      call.options?.cwd === DIR,
  ).length;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(addCheckout).mockResolvedValue(undefined);
  vi.mocked(checkoutDir).mockReturnValue(DIR);
  vi.mocked(runCommands).mockResolvedValue([]);
  vi.mocked(testFilesOf).mockReturnValue([]);
  vi.mocked(verdictOf).mockReturnValue("proves");
  vi.mocked(touchedPackages).mockReturnValue([]);
  vi.mocked(installDependencies).mockResolvedValue(undefined);
});

describe("runAtMergeBase builds the harness bundle in the merge-base checkout before the setup and the tests run", () => {
  it("builds the bundle after the install, and before the setup and the tests", async () => {
    vi.mocked(touchedPackages).mockReturnValue(["tools/harness"]);
    const runner = new FakeRunner([lockFileProbe(true)]);
    const buildsSeen: Record<string, number> = {};
    vi.mocked(installDependencies).mockImplementation(async () => {
      buildsSeen["install"] = buildsIn(runner);
    });
    vi.mocked(runCommands).mockImplementation(
      async (_runner, _dir, commands) => {
        buildsSeen["setup"] ??= buildsIn(runner);
        return commands.map((command) => ({ command, code: 0, output: "" }));
      },
    );
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST);
    expect(buildsSeen).toEqual({ install: 0, setup: 1 });
  });

  it("installs tools/harness even when the PR touches no package, so the bundle can build", async () => {
    vi.mocked(touchedPackages).mockReturnValue([]);
    const runner = new FakeRunner([lockFileProbe(true)]);
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST);
    expect(installDependencies).toHaveBeenCalledWith(
      runner,
      DIR,
      2195,
      { label: "merge base", commit: MERGE_BASE },
      ["tools/harness"],
    );
  });

  it("refuses when the build exits non-zero, naming the fix, runs no command, and still removes the checkout", async () => {
    const runner = new FakeRunner([
      lockFileProbe(true),
      {
        match: (command) => command === "npm",
        result: { code: 1, stderr: "Could not resolve esbuild\n" },
      },
    ]);
    await expect(
      runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST),
    ).rejects.toThrow(
      `Cannot build the harness bundle at the merge base 111122223333 of PR #2195: npm run build exited 1: Could not resolve esbuild. No --run setup or --test command ran at the merge base. To reproduce it, run git worktree add --detach <dir> ${MERGE_BASE}, then npm ci --prefix tools/harness --ignore-scripts --prefer-offline and npm --prefix tools/harness run build in <dir>. A source failure clears when the PR's base branch is merged into its head, which moves the merge base; a host failure clears when the host is fixed. Then rerun harness pr evidence.`,
    );
    expect(runCommands).not.toHaveBeenCalled();
    expect(removeCheckout).toHaveBeenCalledWith(runner, SITE, DIR);
  });
});

describe("runAtMergeBase installs and builds the harness package only when the merge base has its lock file", () => {
  it("builds the harness bundle when the merge base has a harness lock file", async () => {
    const runner = new FakeRunner([lockFileProbe(true)]);
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST);
    expect(installDependencies).toHaveBeenCalledWith(
      runner,
      DIR,
      2195,
      { label: "merge base", commit: MERGE_BASE },
      ["tools/harness"],
    );
    expect(buildsIn(runner)).toBe(1);
  });

  it("skips the harness install and build when the merge base has no harness lock file, and still runs the setup and the tests", async () => {
    const runner = new FakeRunner([lockFileProbe(false)]);
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST);
    expect(installDependencies).toHaveBeenCalledWith(
      runner,
      DIR,
      2195,
      { label: "merge base", commit: MERGE_BASE },
      [],
    );
    expect(buildsIn(runner)).toBe(0);
    expect(runCommands).toHaveBeenCalledWith(
      runner,
      DIR,
      SETUP_THEN_TEST.setup,
    );
    expect(runCommands).toHaveBeenCalledWith(
      runner,
      DIR,
      SETUP_THEN_TEST.tests,
    );
  });

  it("skips the harness install even when the PR touches the harness package and the merge base has no lock file", async () => {
    vi.mocked(touchedPackages).mockReturnValue(["tools/harness"]);
    const runner = new FakeRunner([lockFileProbe(false)]);
    await runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST);
    expect(installDependencies).toHaveBeenCalledWith(
      runner,
      DIR,
      2195,
      { label: "merge base", commit: MERGE_BASE },
      [],
    );
  });

  it("refuses, naming the merge base, when git cannot read its tree, and adds no checkout", async () => {
    const runner = new FakeRunner([
      {
        match: (command, args) => command === "git" && args[0] === "ls-tree",
        result: { code: 128, stderr: "fatal: not a tree object\n" },
      },
    ]);
    await expect(
      runAtMergeBase(runner, SITE, HEAD, MERGE_BASE, SETUP_THEN_TEST),
    ).rejects.toThrow("Cannot read the tree of the merge base 111122223333");
    expect(addCheckout).not.toHaveBeenCalled();
    expect(installDependencies).not.toHaveBeenCalled();
  });
});
