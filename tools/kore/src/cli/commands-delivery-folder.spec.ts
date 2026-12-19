import { beforeEach, expect, test, vi } from "vitest";
import {
  evaluateApp,
  gitAppSource,
  type EvalReport,
} from "../delivery/index.js";
import { evalCommand } from "./commands-delivery.js";
import { fakeContext, parsedArgs } from "./cli-support.js";

vi.mock("node:fs/promises");
vi.mock("../delivery/index.js");
vi.mock("./output.js");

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
    commits: async () => [],
  });
});

test("without --folder the app is the repository, so the git source reads the folder '.'", async () => {
  await evalCommand(
    fakeContext({ parsed: parsedArgs(flags, ["/work/leads"]) }),
  );
  expect(gitAppSource).toHaveBeenCalledWith(
    expect.objectContaining({ dir: "/work/leads", folder: "." }),
  );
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
