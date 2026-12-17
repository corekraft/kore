import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { FakeRunner } from "../testing/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";
import { contractReady, contractRuns } from "./contract.js";
import { installDependencies, touchedPackages } from "./dependencies.js";
import { runsOf } from "./write-runs.js";
import type { Run } from "./section.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

vi.mock("./checkout.js", () => ({
  addCheckout: vi.fn(),
  checkoutDir: vi.fn(),
  removeCheckout: vi.fn(),
  runCommands: vi.fn(),
}));
vi.mock("./contract.js", () => ({
  contractReady: vi.fn(),
  contractRuns: vi.fn(),
}));
vi.mock("./dependencies.js", () => ({
  installDependencies: vi.fn(),
  touchedPackages: vi.fn(),
}));

const PR = 2198;
const ROOT = "/repo";
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const MERGE_BASE = "1111222233334444555566667777888899990000";
const HEAD_DIR = `${ROOT}/.kore/evidence/pr-2198-0123456789ab`;
const SITE = { pr: PR, root: ROOT };
const ENV = { PATH: "/usr/bin" };
const PATHS = ["tools/kore/src/a.ts"];
const HEAD_RUN: Run = { command: "npm test", code: 0, output: "ok\n" };
const RENDER: Run = { command: "render", code: 0, output: "same" };

function input(contract?: { mergeBase: string }): Parameters<typeof runsOf>[1] {
  return {
    pr: PR,
    root: ROOT,
    head: HEAD,
    paths: PATHS,
    commands: ["npm test"],
    env: ENV,
    ...(contract === undefined ? {} : { contract }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(checkoutDir).mockReturnValue(HEAD_DIR);
  vi.mocked(addCheckout).mockResolvedValue(undefined);
  vi.mocked(removeCheckout).mockResolvedValue(undefined);
  vi.mocked(runCommands).mockResolvedValue([HEAD_RUN]);
  vi.mocked(touchedPackages).mockReturnValue([]);
  vi.mocked(installDependencies).mockResolvedValue(undefined);
  vi.mocked(contractReady).mockResolvedValue(undefined);
  vi.mocked(contractRuns).mockResolvedValue([RENDER]);
});

describe("runsOf installs the dependencies a change touches in the head checkout", () => {
  it("installs the packages the changed paths touch in the head checkout, before its commands run", async () => {
    const runner = new FakeRunner();
    vi.mocked(touchedPackages).mockReturnValue(["tools/kore"]);

    await runsOf(runner, input());

    expect(vi.mocked(touchedPackages)).toHaveBeenCalledWith(PATHS);
    expect(vi.mocked(installDependencies)).toHaveBeenCalledWith(
      runner,
      HEAD_DIR,
      PR,
      { label: "head", commit: HEAD },
      ["tools/kore"],
    );
    const installed =
      vi.mocked(installDependencies).mock.invocationCallOrder[0] ?? 0;
    const ran = vi.mocked(runCommands).mock.invocationCallOrder[0] ?? 0;
    expect(ran).toBeGreaterThan(installed);
  });

  it("refuses before any command runs when the dependencies cannot be installed, and removes the checkout", async () => {
    const runner = new FakeRunner();
    vi.mocked(installDependencies).mockRejectedValue(new JudgeError("no npm"));

    await expect(runsOf(runner, input())).rejects.toThrow("no npm");

    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
    expect(vi.mocked(removeCheckout)).toHaveBeenCalledWith(
      runner,
      SITE,
      HEAD_DIR,
    );
  });
});

describe("runsOf runs the commands at the head, in a checkout removed afterwards", () => {
  it("checks out the head, runs each command there, and removes the checkout", async () => {
    const runner = new FakeRunner();

    const runs = await runsOf(runner, input());

    expect(runs).toEqual([HEAD_RUN]);
    expect(vi.mocked(checkoutDir)).toHaveBeenCalledWith(SITE, "", HEAD);
    expect(vi.mocked(addCheckout)).toHaveBeenCalledWith(
      runner,
      SITE,
      HEAD_DIR,
      HEAD,
      "head",
    );
    expect(vi.mocked(runCommands)).toHaveBeenCalledWith(runner, HEAD_DIR, [
      "npm test",
    ]);
    expect(vi.mocked(removeCheckout)).toHaveBeenCalledWith(
      runner,
      SITE,
      HEAD_DIR,
    );
  });

  it("removes the checkout only after its commands ran", async () => {
    const runner = new FakeRunner();

    await runsOf(runner, input());

    const ran = vi.mocked(runCommands).mock.invocationCallOrder[0] ?? 0;
    const removed = vi.mocked(removeCheckout).mock.invocationCallOrder[0] ?? 0;
    expect(removed).toBeGreaterThan(ran);
  });

  it("refuses a head that cannot be checked out, runs nothing, and removes nothing", async () => {
    const runner = new FakeRunner();
    vi.mocked(addCheckout).mockRejectedValue(
      new JudgeError(
        "Cannot check out the head 0123456789ab of PR #2198: bad object. Fetch the head commit into this checkout, then rerun harness pr evidence.",
      ),
    );

    await expect(runsOf(runner, input())).rejects.toThrow(
      /Fetch the head commit/,
    );

    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
    expect(vi.mocked(removeCheckout)).not.toHaveBeenCalled();
  });

  it("removes the checkout even when a command fails to run, and rethrows", async () => {
    const runner = new FakeRunner();
    vi.mocked(runCommands).mockRejectedValue(new Error("no shell"));

    await expect(runsOf(runner, input())).rejects.toThrow("no shell");

    expect(vi.mocked(removeCheckout)).toHaveBeenCalledWith(
      runner,
      SITE,
      HEAD_DIR,
    );
  });

  it("renders nothing and checks nothing for a profile that is not a contract", async () => {
    const runner = new FakeRunner();

    await runsOf(runner, input());

    expect(vi.mocked(contractReady)).not.toHaveBeenCalled();
    expect(vi.mocked(contractRuns)).not.toHaveBeenCalled();
  });
});

describe("runsOf adds a contract's renders after the head's commands", () => {
  it("refuses before any command runs when the contract's renders cannot run", async () => {
    const runner = new FakeRunner();
    vi.mocked(contractReady).mockRejectedValue(new JudgeError("no kore CLI"));

    await expect(
      runsOf(runner, input({ mergeBase: MERGE_BASE })),
    ).rejects.toThrow("no kore CLI");

    expect(vi.mocked(addCheckout)).not.toHaveBeenCalled();
    expect(vi.mocked(runCommands)).not.toHaveBeenCalled();
  });

  it("returns the head's runs, then the renders, in that order", async () => {
    const runner = new FakeRunner();

    const runs = await runsOf(runner, input({ mergeBase: MERGE_BASE }));

    expect(runs).toEqual([HEAD_RUN, RENDER]);
    expect(vi.mocked(contractRuns)).toHaveBeenCalledWith(runner, {
      pr: PR,
      root: ROOT,
      head: HEAD,
      mergeBase: MERGE_BASE,
      environmentVariables: ENV,
    });
  });
});
