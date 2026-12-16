import { beforeEach, expect, test, vi } from "vitest";
import {
  checkAppChange,
  gitAppSource,
  type AppChangeReport,
} from "../delivery/index.js";
import { appCheckCommand } from "./commands-app-check.js";
import { fakeContext, parsedArgs } from "./cli-support.js";
import { print } from "./output.js";

vi.mock("../delivery/index.js");
vi.mock("./output.js");

const pass: AppChangeReport = { verdict: "pass", failures: [] };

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
    appCheckCommand(fakeContext({ parsed: parsedArgs({}, ["/work/leads"]) })),
  ).rejects.toThrow(
    "app-check needs --base <ref>, the commit the pull request branched from",
  );
  expect(checkAppChange).not.toHaveBeenCalled();
});

test("a passing check prints its report as JSON and exits 0", async () => {
  const code = await appCheckCommand(
    fakeContext({ parsed: parsedArgs({ base: "abc" }, ["/work/leads"]) }),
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
    fakeContext({ parsed: parsedArgs({ base: "abc" }, ["/work/leads"]) }),
  );
  expect(code).toBe(1);
  expect(print).toHaveBeenCalledWith(failed, true);
});

test("the repository is read through git with the runner, the base and the app directory", async () => {
  const context = fakeContext({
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

test("--plaintext-scan hands the scan the runner and the app directory, and its absence hands it nothing", async () => {
  const context = fakeContext({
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
    fakeContext({ parsed: parsedArgs({ base: "abc" }, ["/work/leads"]) }),
  );
  expect(checkAppChange).toHaveBeenLastCalledWith(undefined, {
    identitySource: false,
    plaintextScan: undefined,
  });
});

test("--identity-source is passed to the safety-pattern check", async () => {
  await appCheckCommand(
    fakeContext({
      parsed: parsedArgs({ base: "abc", "identity-source": true }, ["/w"]),
    }),
  );
  expect(checkAppChange).toHaveBeenCalledWith(
    undefined,
    expect.objectContaining({ identitySource: true }),
  );
});
