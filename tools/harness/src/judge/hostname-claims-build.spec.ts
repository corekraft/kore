import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { cleanGitEnv } from "../testing/index.js";
import {
  koreBuildRefusal,
  koreSourcesRefusal,
  KORE_SOURCES,
} from "./hostname-claims-build.js";
import { JudgeError } from "./errors.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

vi.mock("../testing/index.js", () => ({
  cleanGitEnv: () =>
    Object.fromEntries(
      Object.entries(process.env).filter(
        (entry): entry is [string, string] =>
          entry[1] !== undefined && !entry[0].startsWith("GIT_"),
      ),
    ),
}));

const ROOT = "/judge";
const SCRATCH = "/scratch/kore-claims-1";
const CLI = "tools/kore/dist/src/cli/cli.js";
const MAIN = "main-sha";
const NEWER = "tools/kore/src/validate/hostnames.ts";

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });
const failed = (stderr: string, code = 1): RunResult => ({
  stdout: "",
  stderr,
  code,
});

const findRunner = (answer: RunResult) => {
  const run = vi.fn(async () => answer);
  return { run } as Runner & { run: typeof run };
};

describe("koreBuildRefusal refuses a kore build older than the sources it judges against", () => {
  it("names the newer source and says to rebuild kore", async () => {
    const refusal = await koreBuildRefusal(
      findRunner(ok(`${NEWER}\n`)),
      ROOT,
      CLI,
    );
    expect(refusal).toMatch(new RegExp(NEWER.replaceAll("/", "\\/")));
    expect(refusal).toMatch(/npm run build in tools\/kore/);
    expect(refusal).toMatch(/rerun the precheck/);
  });

  it("passes a build that no source file is newer than", async () => {
    expect(
      await koreBuildRefusal(findRunner(ok("")), ROOT, CLI),
    ).toBeUndefined();
  });

  it("searches the kore sources for anything newer than the built CLI, from the judge's checkout", async () => {
    const runner = findRunner(ok(""));
    await koreBuildRefusal(runner, ROOT, CLI);
    expect(runner.run).toHaveBeenCalledWith(
      "find",
      [...KORE_SOURCES, "-newer", CLI, "-print", "-quit"],
      { cwd: ROOT },
    );
  });

  it("refuses a deletion-only change, naming the directory the removed source left", async () => {
    const refusal = await koreBuildRefusal(
      findRunner(ok("tools/kore/src/validate\n")),
      ROOT,
      CLI,
    );
    expect(refusal).toMatch(/tools\/kore\/src\/validate/);
    expect(refusal).toMatch(/npm run build in tools\/kore/);
  });

  it("refuses, rather than passes, when the comparison cannot run", async () => {
    const refusal = await koreBuildRefusal(
      findRunner(failed("find: tools/kore/src: No such file", 1)),
      ROOT,
      CLI,
    );
    expect(refusal).toMatch(/could not compare/);
    expect(refusal).toMatch(/No such file/);
  });
});

type Trees = Record<string, string | undefined>;

const absent: RunResult = { stdout: "", stderr: "", code: 1 };

const treesRunner = (
  judged: Trees,
  main: Trees,
  dirty = "",
  broken?: RunResult,
) => {
  const run = vi.fn(
    async (
      command: string,
      args: readonly string[],
      options?: { cwd?: string; env?: Record<string, string> },
    ) => {
      if (command !== "git") {
        return failed(`unexpected ${command}`);
      }
      if (args[0] === "status") {
        return broken ?? ok(dirty);
      }
      if (args[0] !== "rev-parse") {
        return failed(`unexpected git ${args[0]}`);
      }
      if (broken !== undefined) {
        return broken;
      }
      const path = (args[args.length - 1] ?? "").replace(/^HEAD:/, "");
      const trees = options?.cwd === ROOT ? judged : main;
      const tree = path in trees ? trees[path] : `tree-of-${path}`;
      return tree === undefined ? absent : ok(`${tree}\n`);
    },
  );
  return { run } as Runner & { run: typeof run };
};

describe("koreSourcesRefusal refuses a judge checkout whose kore sources are not main's", () => {
  it("passes when every kore source is the same tree on the judge's checkout and on main", async () => {
    expect(
      await koreSourcesRefusal(treesRunner({}, {}), ROOT, SCRATCH, MAIN),
    ).toBeUndefined();
  });

  it("refuses naming the source that differs and main, when the judge's checkout is behind", async () => {
    const refusal = await koreSourcesRefusal(
      treesRunner(
        { "tools/kore/src": "old-tree" },
        { "tools/kore/src": "new" },
      ),
      ROOT,
      SCRATCH,
      MAIN,
    );
    expect(refusal).toMatch(/tools\/kore\/src/);
    expect(refusal).toMatch(new RegExp(MAIN));
    expect(refusal).toMatch(/Update the judge's checkout to origin\/main/);
  });

  it("refuses when a kore source is absent from main", async () => {
    const refusal = await koreSourcesRefusal(
      treesRunner({}, { "tools/kore/package.json": undefined }),
      ROOT,
      SCRATCH,
      MAIN,
    );
    expect(refusal).toMatch(/tools\/kore\/package\.json/);
  });

  it("reads each kore source's tree at HEAD of the judge's checkout and of the main scratch checkout", async () => {
    const runner = treesRunner({}, {});
    await koreSourcesRefusal(runner, ROOT, SCRATCH, MAIN);
    expect(runner.run).toHaveBeenCalledWith(
      "git",
      ["rev-parse", "--verify", "--quiet", "HEAD:tools/kore/src"],
      { cwd: ROOT, env: cleanGitEnv() },
    );
    expect(runner.run).toHaveBeenCalledWith(
      "git",
      ["rev-parse", "--verify", "--quiet", "HEAD:tools/kore/src"],
      { cwd: SCRATCH, env: cleanGitEnv() },
    );
  });

  it("runs each git read in the judge's checkout without a GIT_* variable from the environment", async () => {
    vi.stubEnv("GIT_DIR", "/elsewhere/.git");
    try {
      const runner = treesRunner({}, {});
      await koreSourcesRefusal(runner, ROOT, SCRATCH, MAIN);
      for (const [, , options] of runner.run.mock.calls) {
        expect(options?.env).toBeDefined();
        expect(Object.keys(options?.env ?? {})).not.toContain("GIT_DIR");
      }
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("koreSourcesRefusal reads the judge's checkout for uncommitted changes and git failures", () => {
  it("refuses naming each uncommitted or untracked kore source, even when the committed trees match main's", async () => {
    const refusal = await koreSourcesRefusal(
      treesRunner(
        {},
        {},
        " M tools/kore/src/cli/cli.ts\n?? tools/kore/src/new.ts\n",
      ),
      ROOT,
      SCRATCH,
      MAIN,
    );
    expect(refusal).toMatch(/tools\/kore\/src\/cli\/cli\.ts/);
    expect(refusal).toMatch(/tools\/kore\/src\/new\.ts/);
    expect(refusal).toMatch(/uncommitted or untracked/);
    expect(refusal).toMatch(/remove or stash those changes/);
    expect(refusal).not.toMatch(/commit or remove/);
  });

  it("reads the judge's kore sources for uncommitted and untracked changes, including untracked files", async () => {
    const runner = treesRunner({}, {});
    await koreSourcesRefusal(runner, ROOT, SCRATCH, MAIN);
    expect(runner.run).toHaveBeenCalledWith(
      "git",
      ["status", "--porcelain", "--untracked-files=all", "--", ...KORE_SOURCES],
      { cwd: ROOT, env: cleanGitEnv() },
    );
  });

  it("throws a judge error with git's message when git status fails", async () => {
    await expect(
      koreSourcesRefusal(
        treesRunner({}, {}, "", failed("fatal: not a git repository", 128)),
        ROOT,
        SCRATCH,
        MAIN,
      ),
    ).rejects.toThrow(/fatal: not a git repository/);
    await expect(
      koreSourcesRefusal(
        treesRunner({}, {}, "", failed("fatal: not a git repository", 128)),
        ROOT,
        SCRATCH,
        MAIN,
      ),
    ).rejects.toBeInstanceOf(JudgeError);
  });

  it("throws a judge error, rather than calling the source absent, when rev-parse fails for another reason", async () => {
    const runner = {
      run: vi.fn(async (command: string, args: readonly string[]) => {
        if (args[0] === "status") {
          return ok("");
        }
        return failed("fatal: bad object HEAD", 128);
      }),
    } as Runner;
    await expect(
      koreSourcesRefusal(runner, ROOT, SCRATCH, MAIN),
    ).rejects.toThrow(/fatal: bad object HEAD/);
  });
});
