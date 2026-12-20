import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import type { RunResult, Runner } from "../runtime/index.js";
import { installDependencies, touchedPackages } from "./dependencies.js";

vi.mock("../judge/index.js", async (importOriginal) => ({
  JudgeError: (await importOriginal<typeof import("../judge/index.js")>())
    .JudgeError,
}));

const DIR = "/repo/.kore/evidence/pr-2201-0123456789ab";
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const MERGE_BASE = "1111222233334444555566667777888899990000";
const SUCCESS: RunResult = { stdout: "", stderr: "", code: 0 };
const ERESOLVE: RunResult = {
  stdout: "",
  stderr: "npm ERR! ERESOLVE\n",
  code: 1,
};

function runnerAnswering(answer: (args: readonly string[]) => RunResult) {
  const run = vi.fn<Runner["run"]>((_command, args) =>
    Promise.resolve(answer(args)),
  );
  const runner: Runner = { run };
  return { runner, run };
}

describe("touchedPackages names the packages whose files a change touches", () => {
  it("names tools/kore when a changed path is under it", () => {
    expect(touchedPackages(["tools/kore/src/a.ts", "docs/x.md"])).toEqual([
      "tools/kore",
    ]);
  });

  it("names tools/harness by default when a changed path is under it", () => {
    expect(touchedPackages(["tools/harness/src/a.ts"])).toEqual([
      "tools/harness",
    ]);
  });

  it("names tools/kore and tools/harness for a change to the YAML lint suite under ast-grep, which the harness tier runs and the YAML scalar lint parses with the yaml module of tools/kore", () => {
    expect(
      touchedPackages(["ast-grep/tests/lint-yaml-flow.integration.test.mjs"]),
    ).toEqual(["tools/kore", "tools/harness"]);
  });

  it("names tools/kore for a change under infra/, whose validate task needs tools/kore's tsc", () => {
    expect(touchedPackages(["infra/hosts/vps/site.yaml", "docs/x.md"])).toEqual(
      ["tools/kore"],
    );
  });

  it("names tools/harness for a change under .claude/, whose evidence run installs its dependencies", () => {
    expect(touchedPackages([".claude/agents/writer.md"])).toEqual([
      "tools/harness",
    ]);
  });

  it("names tools/harness for a change to AGENTS.md, whose evidence run installs its dependencies", () => {
    expect(touchedPackages(["AGENTS.md"])).toEqual(["tools/harness"]);
  });

  it("names tools/harness for a change to the pull request template, whose evidence run installs its dependencies", () => {
    expect(touchedPackages([".github/pull_request_template.md"])).toEqual([
      "tools/harness",
    ]);
  });

  it("names nothing for a change under docs/, which installs no package", () => {
    expect(touchedPackages(["docs/x.md"])).toEqual([]);
  });

  it("names nothing for a change outside every package", () => {
    expect(touchedPackages(["docs/x.md", ".mise.toml"])).toEqual([]);
  });

  it("does not name a package for a sibling directory whose name only starts the same", () => {
    expect(touchedPackages(["tools/kore-extra/a.ts"])).toEqual([]);
  });

  it("names the packages in the order they are listed", () => {
    expect(
      touchedPackages(
        ["tools/harness/a.ts", "tools/kore/b.ts"],
        ["tools/kore", "tools/harness"],
      ),
    ).toEqual(["tools/kore", "tools/harness"]);
  });
});

describe("installDependencies installs each package's dependencies from its lockfile in the checkout", () => {
  it("runs npm ci for the package in the checkout, without lifecycle scripts, preferring the cache", async () => {
    const { runner, run } = runnerAnswering(() => SUCCESS);

    await installDependencies(
      runner,
      DIR,
      2201,
      { label: "head", commit: HEAD },
      ["tools/kore"],
    );

    expect(run.mock.calls).toEqual([
      [
        "npm",
        [
          "ci",
          "--prefix",
          "tools/kore",
          "--ignore-scripts",
          "--prefer-offline",
        ],
        { cwd: DIR },
      ],
    ]);
  });

  it("installs nothing when no package is given", async () => {
    const { runner, run } = runnerAnswering(() => SUCCESS);

    await installDependencies(
      runner,
      DIR,
      2201,
      { label: "head", commit: HEAD },
      [],
    );

    expect(run).not.toHaveBeenCalled();
  });
});

describe("installDependencies names the checkout it installs in by its label and commit", () => {
  it("names the merge base, not the head, when the checkout is the merge base's", async () => {
    const { runner } = runnerAnswering(() => ERESOLVE);

    const failure = await installDependencies(
      runner,
      DIR,
      2201,
      { label: "merge base", commit: MERGE_BASE },
      ["tools/harness"],
    )
      .then(() => undefined)
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message:
        "Cannot install the tools/harness dependencies in the checkout of PR #2201's merge base 111122223333: npm ci exited 1: npm ERR! ERESOLVE. Commands in that package cannot run without them, so none ran; check that tools/harness/package-lock.json matches its package.json and the npm registry is reachable, then rerun harness pr evidence.",
    });
  });
});

describe("installDependencies stops at a failed install and names its cause", () => {
  it("installs each package in the order given, and stops at the first that fails", async () => {
    const { runner, run } = runnerAnswering((args) =>
      args[2] === "tools/kore" ? ERESOLVE : SUCCESS,
    );

    await expect(
      installDependencies(runner, DIR, 2201, { label: "head", commit: HEAD }, [
        "tools/kore",
        "tools/harness",
      ]),
    ).rejects.toThrow(JudgeError);

    expect(run.mock.calls.map(([, args]) => args[2])).toEqual(["tools/kore"]);
  });

  it("names the package, the PR, the head, npm's error and how to recover when an install fails", async () => {
    const { runner } = runnerAnswering(() => ERESOLVE);

    const failure = await installDependencies(
      runner,
      DIR,
      2201,
      { label: "head", commit: HEAD },
      ["tools/kore"],
    )
      .then(() => undefined)
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message:
        "Cannot install the tools/kore dependencies in the checkout of PR #2201's head 0123456789ab: npm ci exited 1: npm ERR! ERESOLVE. Commands in that package cannot run without them, so none ran; check that tools/kore/package-lock.json matches its package.json and the npm registry is reachable, then rerun harness pr evidence.",
    });
  });

  it("says no output when npm prints nothing on a failed install", async () => {
    const { runner } = runnerAnswering(() => ({
      stdout: "",
      stderr: "",
      code: 2,
    }));

    const failure = await installDependencies(
      runner,
      DIR,
      2201,
      { label: "head", commit: HEAD },
      ["tools/harness"],
    )
      .then(() => undefined)
      .catch((error: unknown) => error);

    expect(failure).toMatchObject({
      message:
        "Cannot install the tools/harness dependencies in the checkout of PR #2201's head 0123456789ab: npm ci exited 2: no output. Commands in that package cannot run without them, so none ran; check that tools/harness/package-lock.json matches its package.json and the npm registry is reachable, then rerun harness pr evidence.",
    });
  });
});
