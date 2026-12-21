import { beforeEach, expect, test, vi } from "vitest";
import {
  checkAppChange,
  gitAppSource,
  type AppChangeReport,
} from "../delivery/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { appCheckCommand } from "./commands-app-check.js";
import { fakeContext, parsedArgs } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("../delivery/index.js");
vi.mock("./output.js");

const pass: AppChangeReport = { verdict: "pass", failures: [] };
const GIT = "git";

function gitRunner(top: string, prefix: string): Runner {
  return {
    run: vi.fn(async (_command: string, args: string[]) => {
      const verb = args.slice(2).join(" ");
      if (verb === "rev-parse --show-toplevel") {
        return { stdout: `${top}\n`, stderr: "", code: 0 };
      }
      if (verb === "rev-parse --show-prefix") {
        return { stdout: `${prefix}\n`, stderr: "", code: 0 };
      }
      throw new Error(`unscripted git call: ${args.join(" ")}`);
    }),
  } as unknown as Runner;
}

function notARepository(): Runner {
  return {
    run: vi.fn(async (_command: string, args: string[]) => {
      throw new CommandError(GIT, args, {
        stdout: "",
        stderr: "fatal: not a git repository",
        code: 128,
      });
    }),
  } as unknown as Runner;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(checkAppChange).mockResolvedValue(pass);
});

test("without an application directory it names the whole command and checks nothing", async () => {
  await expect(
    appCheckCommand(fakeContext({ parsed: parsedArgs({ base: "main" }) })),
  ).rejects.toThrow(
    "app-check needs the app directory: kore app-check <dir> --base <ref> [--plaintext-scan] [--identity-source]",
  );
  expect(checkAppChange).not.toHaveBeenCalled();
});

test("without --base it names the commit the pull request branched from", async () => {
  await expect(
    appCheckCommand(
      fakeContext({
        runner: gitRunner("/work/leads", ""),
        parsed: parsedArgs({}, ["/work/leads"]),
      }),
    ),
  ).rejects.toThrow(
    "app-check needs --base <ref>, the commit the pull request branched from",
  );
  expect(checkAppChange).not.toHaveBeenCalled();
});

test("a passing check prints its report as JSON and exits 0", async () => {
  const code = await appCheckCommand(
    fakeContext({
      runner: gitRunner("/work/leads", ""),
      parsed: parsedArgs({ base: "abc" }, ["/work/leads"]),
    }),
  );
  expect(code).toBe(0);
  expect(print).toHaveBeenCalledWith(pass, true);
});

test("a failing check prints each finding and exits 1, so the pull request check fails", async () => {
  const failed: AppChangeReport = {
    verdict: "fail",
    failures: ["tests/n1-scripts.test.mjs:1: plaintext-secret:Postgres"],
  };
  vi.mocked(checkAppChange).mockResolvedValue(failed);
  const code = await appCheckCommand(
    fakeContext({
      runner: gitRunner("/work/leads", ""),
      parsed: parsedArgs({ base: "abc" }, ["/work/leads"]),
    }),
  );
  expect(code).toBe(1);
  expect(print).toHaveBeenCalledWith(failed, true);
});

test("the repository is read through git with the runner, the base and the app directory", async () => {
  const context = fakeContext({
    runner: gitRunner("/work/leads", ""),
    parsed: parsedArgs({ base: "abc" }, ["/work/leads"]),
  });
  await appCheckCommand(context);
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({
      runner: context.runner,
      dir: "/work/leads",
      base: "abc",
    }),
  );
});

test("an app directory at the root of its repository is checked with the folder '.'", async () => {
  await appCheckCommand(
    fakeContext({
      runner: gitRunner("/work/leads", ""),
      parsed: parsedArgs({ base: "abc" }, ["/work/leads"]),
    }),
  );
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({ dir: "/work/leads", folder: "." }),
  );
});

test("an app directory inside a repository is checked with the repository top and the folder's path in it", async () => {
  await appCheckCommand(
    fakeContext({
      runner: gitRunner("/work/kore", "apps/undercurrent/"),
      parsed: parsedArgs({ base: "abc" }, ["/work/kore/apps/undercurrent"]),
    }),
  );
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({ dir: "/work/kore", folder: "apps/undercurrent" }),
  );
});

test("a directory outside any git repository is refused, and the message names the fix", async () => {
  await expect(
    appCheckCommand(
      fakeContext({
        runner: notARepository(),
        parsed: parsedArgs({ base: "abc" }, ["/work/nowhere"]),
      }),
    ),
  ).rejects.toThrow(
    "app-check cannot read /work/nowhere with git: it is not inside a git repository, so nothing is checked. Pass the app directory inside its repository, such as apps/undercurrent in a kore checkout, then rerun the check.",
  );
  expect(checkAppChange).not.toHaveBeenCalled();
});

test("a git failure that is not a missing repository keeps git's own message, and checks nothing", async () => {
  const ownership: Runner = {
    run: vi.fn(async (_command: string, args: string[]) => {
      throw new CommandError(GIT, args, {
        stdout: "",
        stderr:
          "fatal: detected dubious ownership in repository at '/work/kore'",
        code: 128,
      });
    }),
  } as unknown as Runner;
  await expect(
    appCheckCommand(
      fakeContext({
        runner: ownership,
        parsed: parsedArgs({ base: "abc" }, ["/work/kore"]),
      }),
    ),
  ).rejects.toThrow("detected dubious ownership");
  expect(checkAppChange).not.toHaveBeenCalled();
});

test("--plaintext-scan hands the scan the runner and the app directory, and its absence hands it nothing", async () => {
  const context = fakeContext({
    runner: gitRunner("/work/leads", ""),
    parsed: parsedArgs({ base: "abc", "plaintext-scan": true }, [
      "/work/leads",
    ]),
  });
  await appCheckCommand(context);
  expect(checkAppChange).toHaveBeenLastCalledWith(undefined, {
    identitySource: false,
    plaintextScan: { runner: context.runner, dir: "/work/leads" },
  });
  await appCheckCommand(
    fakeContext({
      runner: gitRunner("/work/leads", ""),
      parsed: parsedArgs({ base: "abc" }, ["/work/leads"]),
    }),
  );
  expect(checkAppChange).toHaveBeenLastCalledWith(undefined, {
    identitySource: false,
    plaintextScan: undefined,
  });
});

test("--identity-source is passed to the safety-pattern check", async () => {
  await appCheckCommand(
    fakeContext({
      runner: gitRunner("/w", ""),
      parsed: parsedArgs({ base: "abc", "identity-source": true }, ["/w"]),
    }),
  );
  expect(checkAppChange).toHaveBeenCalledWith(
    undefined,
    expect.objectContaining({ identitySource: true }),
  );
});
