import { beforeEach, expect, test, vi } from "vitest";
import {
  evaluateApp,
  gitAppSource,
  type EvalReport,
} from "../delivery/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { evalCommand } from "./commands-delivery.js";
import { fakeContext, parsedArgs } from "./cli-support.js";

vi.mock("node:fs/promises");
vi.mock("../delivery/index.js");
vi.mock("./output.js");

function gitAnswering(stdout: string) {
  const run = vi.fn<Runner["run"]>(async () => ({
    stdout,
    stderr: "",
    code: 0,
  }));
  return { run, runner: { run } satisfies Runner };
}

const digest = `sha256:${"a".repeat(64)}`;
const flags = {
  base: "main",
  version: "1.2.3+abc1234",
  digest,
  today: "2026-11-23",
};

const report: EvalReport = {
  verdict: "pass",
  version: "1.2.3+abc1234",
  digest,
  failures: [],
  warnings: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(evaluateApp).mockResolvedValue(report);
  vi.mocked(gitAppSource).mockReturnValue({
    flagsText: async () => undefined,
    baseFlagsText: async () => undefined,
    trackedPaths: async () => [],
    changedPaths: async () => [],
    changes: async () => [],
    headText: async () => "",
    headMessage: async () => "",
    headSha: async () => "",
    commits: async () => [],
  });
});

test("without --folder, a <dir> at the repository root makes the app the repository, so the git source reads the folder '.'", async () => {
  await evalCommand(
    fakeContext({
      parsed: parsedArgs(flags, ["/work/leads"]),
      runner: gitAnswering("/work/leads\n\n").runner,
    }),
  );
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({ dir: "/work/leads", folder: "." }),
  );
});

test("without --folder, the app folder is the prefix git reports for <dir>, and the scans and N-1 steps run in <dir>", async () => {
  const git = gitAnswering("/work/leads\napps/undercurrent/\n");
  const context = fakeContext({
    parsed: parsedArgs({ ...flags, "plaintext-scan": true }, [
      "/work/leads/apps/undercurrent",
    ]),
    runner: git.runner,
  });
  await evalCommand(context);
  expect(git.run).toHaveBeenCalledWith("git", [
    "-C",
    "/work/leads/apps/undercurrent",
    "rev-parse",
    "--show-toplevel",
    "--show-prefix",
  ]);
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({
      dir: "/work/leads",
      folder: "apps/undercurrent",
    }),
  );
  expect(evaluateApp).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      plaintextScan: {
        runner: context.runner,
        dir: "/work/leads/apps/undercurrent",
      },
      n1: expect.objectContaining({
        dir: "/work/leads/apps/undercurrent",
      }),
    }),
  );
});

test("without --folder, a <dir> outside any git repository is refused with git's reason and the --folder way out, and nothing is evaluated", async () => {
  const notARepository = new CommandError(
    "git",
    ["-C", "/work/leads", "rev-parse", "--show-toplevel", "--show-prefix"],
    {
      stdout: "",
      stderr: "fatal: not a git repository (or any parent up to mount point /)",
      code: 128,
    },
  );
  const run = vi.fn<Runner["run"]>().mockRejectedValue(notARepository);
  const runner = { run } satisfies Runner;
  await expect(
    evalCommand(
      fakeContext({ parsed: parsedArgs(flags, ["/work/leads"]), runner }),
    ),
  ).rejects.toThrow(
    "eval could not find the app folder of /work/leads with git: fatal: not a git repository (or any parent up to mount point /). Check that git is installed and that <dir> is inside a git repository, or pass --folder <path> with the repository as <dir>",
  );
  expect(evaluateApp).not.toHaveBeenCalled();
});

test("without --folder, a missing git is refused with the git error, not a stack trace", async () => {
  const run = vi
    .fn<Runner["run"]>()
    .mockRejectedValue(new Error("spawn git ENOENT"));
  const runner = { run } satisfies Runner;
  await expect(
    evalCommand(
      fakeContext({ parsed: parsedArgs(flags, ["/work/leads"]), runner }),
    ),
  ).rejects.toThrow(
    "eval could not find the app folder of /work/leads with git: spawn git ENOENT. Check that git is installed",
  );
  expect(evaluateApp).not.toHaveBeenCalled();
});

test("--folder names the app folder inside the repository, and the git source reads that folder", async () => {
  await evalCommand(
    fakeContext({
      parsed: parsedArgs({ ...flags, folder: "apps/undercurrent" }, [
        "/work/leads",
      ]),
    }),
  );
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({
      dir: "/work/leads",
      folder: "apps/undercurrent",
    }),
  );
});

test("--folder with a trailing slash or a ./ prefix is the same folder", async () => {
  await evalCommand(
    fakeContext({
      parsed: parsedArgs({ ...flags, folder: "./apps/undercurrent/" }, [
        "/work/leads",
      ]),
    }),
  );
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({ folder: "apps/undercurrent" }),
  );
});

test("--folder runs the plaintext scan and the N-1 steps in the app folder, so each file path is the app's", async () => {
  const context = fakeContext({
    parsed: parsedArgs(
      { ...flags, folder: "apps/undercurrent", "plaintext-scan": true },
      ["/work/leads"],
    ),
  });
  await evalCommand(context);
  expect(evaluateApp).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({
      plaintextScan: {
        runner: context.runner,
        dir: "/work/leads/apps/undercurrent",
      },
      n1: expect.objectContaining({
        dir: "/work/leads/apps/undercurrent",
      }),
    }),
  );
});

test("a --folder that is absolute or leaves the repository is refused, naming a folder inside it", async () => {
  await expect(
    evalCommand(
      fakeContext({
        parsed: parsedArgs({ ...flags, folder: "/etc" }, ["/work/leads"]),
      }),
    ),
  ).rejects.toThrow(
    'eval --folder must be a relative folder inside the repository, such as apps/undercurrent; got "/etc"',
  );
  await expect(
    evalCommand(
      fakeContext({
        parsed: parsedArgs({ ...flags, folder: "../other" }, ["/work/leads"]),
      }),
    ),
  ).rejects.toThrow(
    'eval --folder must be a relative folder inside the repository, such as apps/undercurrent; got "../other"',
  );
  expect(evaluateApp).not.toHaveBeenCalled();
});
