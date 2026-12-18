import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { requireRecordedAncestor } from "./version-fence-compare.js";
import { fakeRepository } from "./platform-support.js";

const commandName = "git";

const RECORDED = "1111111111111111111111111111111111111111";
const HEAD = "2222222222222222222222222222222222222222";
const UNKNOWN = "3333333333333333333333333333333333333333";

type Scenario = {
  fetchFails?: boolean;
  known?: string[];
  recorded?: string;
  ancestor?: boolean | "error";
  catFile?: "error" | "bad object";
  revParseFails?: boolean;
};

const nonprod = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": true },
}) as unknown as Repository;

const nonprodFlagOff = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": false },
}) as unknown as Repository;

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });

const failure = (args: readonly string[], stderr: string, code = 1) =>
  new CommandError(commandName, args, { stdout: "", stderr, code });

function catFile(scenario: Scenario, args: readonly string[]): RunResult {
  if (scenario.catFile === "error") {
    throw failure(args, "fatal: unable to read object database", 128);
  }
  if (scenario.catFile === "bad object") {
    throw failure(args, `error: bad object ${RECORDED}`, 128);
  }
  const commit = (args[2] ?? "").replace(/\^\{commit\}$/, "");
  if (!(scenario.known ?? [RECORDED, HEAD]).includes(commit)) {
    throw failure(args, "fatal: Not a valid object name", 128);
  }
  return ok();
}

function mergeBase(scenario: Scenario, args: readonly string[]): RunResult {
  if (scenario.ancestor === "error") {
    throw failure(args, "fatal: bad object", 128);
  }
  const [, , older, newer] = args;
  const isRecordedAndHead =
    older === (scenario.recorded ?? RECORDED) && newer === HEAD;
  if (scenario.ancestor === false || !isRecordedAndHead) {
    throw failure(args, "", 1);
  }
  return ok();
}

function answerGit(scenario: Scenario, args: readonly string[]): RunResult {
  switch (args[0]) {
    case "fetch":
      if (scenario.fetchFails) {
        throw failure(args, "fatal: unable to access origin", 128);
      }
      return ok();
    case "rev-parse":
      if (scenario.revParseFails) {
        throw failure(args, "fatal: not a git repository", 128);
      }
      return ok(`${HEAD}\n`);
    case "cat-file":
      return catFile(scenario, args);
    case "merge-base":
      return mergeBase(scenario, args);
    default:
      throw new Error(`unexpected git call: git ${args.join(" ")}`);
  }
}

function gitRunner(scenario: Scenario) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command !== "git") {
      throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
    }
    return answerGit(scenario, args);
  });
  return { runner: { run } as unknown as Runner, run };
}

test("passes when the recorded commit is the head", async () => {
  const { runner, run } = gitRunner({ known: [HEAD], recorded: HEAD });
  await expect(
    requireRecordedAncestor(nonprod, runner, HEAD),
  ).resolves.toBeUndefined();
  expect(run.mock.calls.map(([, args]) => args)).toContainEqual([
    "merge-base",
    "--is-ancestor",
    HEAD,
    HEAD,
  ]);
});

test("passes when the recorded commit is an ancestor of the head", async () => {
  const { runner, run } = gitRunner({});
  await expect(
    requireRecordedAncestor(nonprod, runner, RECORDED),
  ).resolves.toBeUndefined();
  expect(run.mock.calls.map(([, args]) => args)).toContainEqual([
    "merge-base",
    "--is-ancestor",
    RECORDED,
    HEAD,
  ]);
});

test("refuses a checkout that does not contain the recorded commit, and names both commits and the fix", async () => {
  const { runner } = gitRunner({ ancestor: false });
  const error = await requireRecordedAncestor(nonprod, runner, RECORDED).catch(
    (e) => e,
  );
  expect(error.message).toContain(HEAD);
  expect(error.message).toContain(RECORDED);
  expect(error.message).toContain("does not contain");
  expect(error.message).toContain("git fetch origin main");
});

test("fetches origin main before any other git command", async () => {
  const { runner, run } = gitRunner({});
  await requireRecordedAncestor(nonprod, runner, RECORDED);
  expect(run.mock.calls[0]?.[1]).toEqual(["fetch", "origin", "main"]);
});

test("refuses when the fetch of origin main fails, names the fetch fix, and runs no later git command", async () => {
  const { runner, run } = gitRunner({ fetchFails: true });
  const error = await requireRecordedAncestor(nonprod, runner, RECORDED).catch(
    (e) => e,
  );
  expect(error.message).toBe(
    `git fetch origin main failed: git fetch origin main failed (128): fatal: unable to access origin. The version fence cannot compare this checkout with the recorded commit ${RECORDED}. Fetch main with git fetch origin main, then rerun platform up.`,
  );
  expect(run.mock.calls.map(([, args]) => args)).toEqual([
    ["fetch", "origin", "main"],
  ]);
});

test("refuses a recorded commit that is unknown after the fetch, and names the fix", async () => {
  const { runner } = gitRunner({ known: [HEAD] });
  const error = await requireRecordedAncestor(nonprod, runner, UNKNOWN).catch(
    (e) => e,
  );
  expect(error.message).toContain(UNKNOWN);
  expect(error.message).toContain("of nonprod is not in the history");
  expect(error.message).toContain("rerun from a checkout at or after");
});

test("names git's own message, not an unknown commit, when the recorded commit is a bad object", async () => {
  const { runner } = gitRunner({ catFile: "bad object" });
  const error = await requireRecordedAncestor(nonprod, runner, RECORDED).catch(
    (e) => e,
  );
  expect(error.message).toContain("bad object");
  expect(error.message).not.toContain("is not in the history");
  expect(error.message).toContain("git fetch origin main");
});

test("names both commits and the fix when git fails to compare them", async () => {
  const { runner } = gitRunner({ ancestor: "error" });
  const error = await requireRecordedAncestor(nonprod, runner, RECORDED).catch(
    (e) => e,
  );
  expect(error.message).toContain(RECORDED);
  expect(error.message).toContain(HEAD);
  expect(error.message).toContain("git fetch origin main");
});

test("names git's own message and the fix when the commit check fails for another reason", async () => {
  const { runner } = gitRunner({ catFile: "error" });
  const error = await requireRecordedAncestor(nonprod, runner, RECORDED).catch(
    (e) => e,
  );
  expect(error.message).toContain("unable to read object database");
  expect(error.message).toContain("git fetch origin main");
});

test("does nothing and runs no git command while the flag is off", async () => {
  const { runner, run } = gitRunner({ ancestor: false });
  await expect(
    requireRecordedAncestor(nonprodFlagOff, runner, RECORDED),
  ).resolves.toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("compares the checkout with the recorded commit while the flag is on", async () => {
  const { runner, run } = gitRunner({});
  await requireRecordedAncestor(nonprod, runner, RECORDED);
  expect(run.mock.calls.map(([, args]) => args)).toContainEqual([
    "merge-base",
    "--is-ancestor",
    RECORDED,
    HEAD,
  ]);
});

test("names the recorded commit and the fetch fix when the head cannot be read", async () => {
  const { runner } = gitRunner({ revParseFails: true });
  const error = await requireRecordedAncestor(nonprod, runner, RECORDED).catch(
    (e) => e,
  );
  expect(error.message).toContain(RECORDED);
  expect(error.message).toContain("git fetch origin main");
});
