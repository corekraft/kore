import { beforeEach, describe, expect, it, vi } from "vitest";
import { bundleMainRoot, type Runner } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { withoutGit } from "./local-api.js";
import { originRepoOf } from "./origin-repo.js";

vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  bundleMainRoot: vi.fn(),
}));

vi.mock("./local-api.js", () => ({
  withoutGit: () => ({ PATH: "/usr/bin" }),
}));

const MAIN = "/main";
const CLEAN = withoutGit({});

function depsReturning(stdout: string, code = 0, stderr = "") {
  return {
    env: {},
    runner: {
      run: vi.fn<Runner["run"]>(() =>
        Promise.resolve({ code, stdout, stderr }),
      ),
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(bundleMainRoot).mockResolvedValue(MAIN);
});

describe("the origin repository of the main checkout", () => {
  it("names an https GitHub origin as owner/name", async () => {
    const deps = depsReturning("https://github.com/corekraft/kore.git\n");

    expect(await originRepoOf(deps)).toBe("corekraft/kore");
  });

  it("names an ssh GitHub origin as owner/name, with or without the .git suffix", async () => {
    expect(
      await originRepoOf(depsReturning("git@github.com:corekraft/kore.git")),
    ).toBe("corekraft/kore");
    expect(
      await originRepoOf(depsReturning("git@github.com:corekraft/kore")),
    ).toBe("corekraft/kore");
  });

  it("names an https GitHub origin with a trailing slash as owner/name", async () => {
    expect(
      await originRepoOf(depsReturning("https://github.com/corekraft/kore/\n")),
    ).toBe("corekraft/kore");
  });

  it("reads the origin remote in the main checkout, not in the current one", async () => {
    const deps = depsReturning("https://github.com/corekraft/kore");

    await originRepoOf(deps);

    expect(deps.runner.run).toHaveBeenCalledExactlyOnceWith(
      "git",
      ["remote", "get-url", "origin"],
      { cwd: MAIN, env: CLEAN },
    );
  });

  it("refuses, naming the build, when the main checkout cannot be found", async () => {
    vi.mocked(bundleMainRoot).mockResolvedValue(undefined);
    const deps = depsReturning("https://github.com/corekraft/kore");

    await expect(originRepoOf(deps)).rejects.toThrow(JudgeError);
    await expect(originRepoOf(deps)).rejects.toThrow(
      "Run the built skills/bin/harness.mjs (mise run harness-build)",
    );
    expect(deps.runner.run).not.toHaveBeenCalled();
  });

  it("refuses an origin that is not a GitHub repository, naming the remote to set", async () => {
    const deps = depsReturning("https://gitlab.example.com/corekraft/kore.git");

    await expect(originRepoOf(deps)).rejects.toThrow(
      "The main checkout's origin remote is not a GitHub repository (https://gitlab.example.com/corekraft/kore.git). Set it with `git remote set-url origin <url>`, then rerun.",
    );
  });

  it("refuses, saying there is no origin, when git cannot read the remote", async () => {
    const deps = depsReturning("", 2, "fatal: No such remote 'origin'");

    await expect(originRepoOf(deps)).rejects.toThrow(
      "(fatal: No such remote 'origin')",
    );
  });
});
