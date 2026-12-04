import { describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import {
  koreBuildRefusal,
  koreSourcesRefusal,
  KORE_SOURCES,
} from "./hostname-claims-build.js";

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

  it("searches the kore sources for files newer than the built CLI, from the judge's checkout", async () => {
    const runner = findRunner(ok(""));
    await koreBuildRefusal(runner, ROOT, CLI);
    expect(runner.run).toHaveBeenCalledWith(
      "find",
      [...KORE_SOURCES, "-type", "f", "-newer", CLI, "-print", "-quit"],
      { cwd: ROOT },
    );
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

const treesRunner = (judged: Trees, main: Trees) => {
  const run = vi.fn(
    async (
      command: string,
      args: readonly string[],
      options?: { cwd?: string },
    ) => {
      if (command !== "git" || args[0] !== "rev-parse") {
        return failed(`unexpected ${command}`);
      }
      const path = (args[args.length - 1] ?? "").replace(/^HEAD:/, "");
      const trees = options?.cwd === ROOT ? judged : main;
      const tree = path in trees ? trees[path] : `tree-of-${path}`;
      return tree === undefined
        ? failed("fatal: bad revision")
        : ok(`${tree}\n`);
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
      { cwd: ROOT },
    );
    expect(runner.run).toHaveBeenCalledWith(
      "git",
      ["rev-parse", "--verify", "--quiet", "HEAD:tools/kore/src"],
      { cwd: SCRATCH },
    );
  });
});
