import { expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { requireRecordedAncestor } from "./version-fence-compare.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("./kore-repository.js", () => ({
  git: async (
    repository: { root: string },
    runner: { run: (...a: unknown[]) => Promise<{ stdout: string }> },
    args: string[],
  ) =>
    (
      await runner.run("git", args, {
        cwd: repository.root,
        capture: true,
        env: Object.fromEntries(
          Object.entries(process.env).filter(
            ([key]) => !key.startsWith("GIT_"),
          ),
        ),
      })
    ).stdout,
}));

vi.mock("./probe.js", () => ({
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

const commandName = "git";

const RECORDED = "1111111111111111111111111111111111111111";
const HEAD = "2222222222222222222222222222222222222222";
const UNKNOWN = "3333333333333333333333333333333333333333";

type Scenario = {
  fetchFails?: boolean;
  known?: string[];
  ancestor?: boolean | "error";
  catFile?: "error";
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

function gitRunner(scenario: Scenario) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command !== "git") {
      throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
    }
    switch (args[0]) {
      case "fetch":
        if (scenario.fetchFails) {
          throw failure(args, "fatal: unable to access origin", 128);
        }
        return ok();
      case "rev-parse":
        return ok(`${HEAD}\n`);
      case "cat-file": {
        if (scenario.catFile === "error") {
          throw failure(args, "fatal: unable to read object database", 128);
        }
        const commit = (args[2] ?? "").replace(/\^\{commit\}$/, "");
        if (!(scenario.known ?? [RECORDED, HEAD]).includes(commit)) {
          throw failure(args, "fatal: Not a valid object name", 128);
        }
        return ok();
      }
      default:
        if (scenario.ancestor === "error") {
          throw failure(args, "fatal: bad object", 128);
        }
        if (scenario.ancestor === false) {
          throw failure(args, "", 1);
        }
        return ok();
    }
  });
  return { runner: { run } as unknown as Runner, run };
}

test("passes when the recorded commit is the head", async () => {
  const { runner } = gitRunner({ known: [HEAD] });
  await expect(
    requireRecordedAncestor(nonprod, runner, HEAD),
  ).resolves.toBeUndefined();
});

test("passes when the recorded commit is an ancestor of the head", async () => {
  const { runner } = gitRunner({});
  await expect(
    requireRecordedAncestor(nonprod, runner, RECORDED),
  ).resolves.toBeUndefined();
});

test("refuses an older checkout, and names both commits and the fix", async () => {
  const { runner } = gitRunner({ ancestor: false });
  const error = await requireRecordedAncestor(nonprod, runner, RECORDED).catch(
    (e) => e,
  );
  expect(error.message).toContain(HEAD);
  expect(error.message).toContain(RECORDED);
  expect(error.message).toContain("git fetch origin main");
});

test("fetches origin main before it compares", async () => {
  const { runner, run } = gitRunner({});
  await requireRecordedAncestor(nonprod, runner, RECORDED);
  expect(run.mock.calls[0]?.[1]).toEqual(["fetch", "origin", "main"]);
});

test("refuses when the fetch of origin main fails, and names the fetch fix", async () => {
  const { runner } = gitRunner({ fetchFails: true });
  const error = await requireRecordedAncestor(nonprod, runner, RECORDED).catch(
    (e) => e,
  );
  expect(error.message).toContain("git fetch origin main failed");
});

test("refuses a recorded commit that is unknown after the fetch, and names the fix", async () => {
  const { runner } = gitRunner({ known: [HEAD] });
  const error = await requireRecordedAncestor(nonprod, runner, UNKNOWN).catch(
    (e) => e,
  );
  expect(error.message).toContain(UNKNOWN);
  expect(error.message).toContain("rerun from a checkout at or after");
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
  expect(run.mock.calls.map(([, args]) => args[0])).toContain("merge-base");
});
