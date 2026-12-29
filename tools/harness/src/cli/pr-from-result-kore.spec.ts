import { expect, it, vi } from "vitest";
import {
  commitResult,
  unpackIfNeeded,
  worktreeOf,
} from "./pr-from-result-kore.js";
import {
  BRANCH,
  depsFor,
  DIGEST,
  fail,
  ok,
  KORE,
  OTHER_DIGEST,
  RECORD,
  RESULT,
  ROOT,
  WT,
} from "./pr-from-result-support.js";

const CLI = "tools/kore/dist/src/cli/cli.js";
const UNPACK = `node ${KORE} ticket-result unpack ${RESULT} ${ROOT} ${WT}`;
const COMMIT_INPUT = {
  root: ROOT,
  worktree: WT,
  file: RESULT,
  digest: "ab".repeat(32),
  title: "fix(agent-runtime): a caller above the limit",
};
const UNPACK_INPUT = {
  root: ROOT,
  branch: BRANCH,
  worktree: WT,
  file: RESULT,
  digest: DIGEST,
};

it("places each ticket worktree under the checkout's worktrees folder", () => {
  expect(worktreeOf(ROOT, "ticket-9304-result")).toBe(WT);
});

it("unpacks with kore when the worktree does not exist yet", async () => {
  const { deps, runner } = depsFor({ [UNPACK]: ok("{}") }, [KORE]);
  await unpackIfNeeded(deps, UNPACK_INPUT);
  expect(runner.keys).toEqual([UNPACK]);
  expect(runner.cwds.get(UNPACK)).toBe(ROOT);
});

it("runs nothing when the worktree holds the record of its own digest", async () => {
  const { deps, runner } = depsFor({}, [KORE, WT], { [RECORD]: DIGEST });
  await unpackIfNeeded(deps, UNPACK_INPUT);
  expect(runner.keys).toEqual([]);
});

it("refuses an existing worktree with no record, and runs nothing", async () => {
  const { deps, runner } = depsFor({}, [KORE, WT]);
  await expect(unpackIfNeeded(deps, UNPACK_INPUT)).rejects.toThrow(
    `The worktree folder ${WT} has no record of a complete unpack of digest ${DIGEST}, so nothing was unpacked, committed or pushed; look at the folder, remove it with git worktree remove --force ${WT}, then rerun.`,
  );
  expect(runner.keys).toEqual([]);
});

it("refuses an existing worktree whose record names another digest", async () => {
  const { deps, runner } = depsFor({}, [KORE, WT], {
    [RECORD]: OTHER_DIGEST,
  });
  await expect(unpackIfNeeded(deps, UNPACK_INPUT)).rejects.toThrow(
    `The worktree folder ${WT} has no record of a complete unpack of digest ${DIGEST}`,
  );
  expect(runner.keys).toEqual([]);
});

it("replaces a record that an earlier run left, and writes it once kore unpack exits 0", async () => {
  const { deps } = depsFor({ [UNPACK]: ok("{}") }, [KORE], {
    [RECORD]: OTHER_DIGEST,
  });
  await unpackIfNeeded(deps, UNPACK_INPUT);
  expect(await deps.fs.readFile(RECORD)).toBe(DIGEST);
});

it("removes the record and writes none when kore unpack fails", async () => {
  const { deps } = depsFor(
    { [UNPACK]: fail("the secret scan did not run\n") },
    [KORE],
    {
      [RECORD]: DIGEST,
    },
  );
  await expect(unpackIfNeeded(deps, UNPACK_INPUT)).rejects.toThrow(
    'kore ticket-result unpack failed with "the secret scan did not run", so nothing was unpacked; fix the reason, then rerun.',
  );
  expect(await deps.fs.exists(RECORD)).toBe(false);
});

it("refuses to unpack when the kore CLI is not built, and says how to build it", async () => {
  const { deps, runner } = depsFor({}, []);
  deps.fs.exists = vi.fn(async () => false);
  await expect(unpackIfNeeded(deps, UNPACK_INPUT)).rejects.toThrow(
    `The kore CLI is not built at ${CLI}, so the result cannot be unpacked; run npm --prefix tools/kore run build, then rerun.`,
  );
  expect(runner.keys).toEqual([]);
});

it("names the stderr of a kore unpack that fails", async () => {
  const { deps } = depsFor(
    { [UNPACK]: fail("the secret scan did not run\n") },
    [KORE],
  );
  await expect(unpackIfNeeded(deps, UNPACK_INPUT)).rejects.toThrow(
    'kore ticket-result unpack failed with "the secret scan did not run", so nothing was unpacked; fix the reason, then rerun.',
  );
});

const COMMIT_MESSAGE = `${COMMIT_INPUT.title}\n\nCo-Authored-By: Claude <noreply@anthropic.com>`;
const COMMIT_COMMAND = `node ${KORE} ticket-result commit ${RESULT} ${WT} --digest ${"ab".repeat(32)} --message ${COMMIT_MESSAGE}`;

it("names Claude as writer in the commit message, after an empty line", async () => {
  const { deps, runner } = depsFor(
    { [COMMIT_COMMAND]: ok(JSON.stringify({ commit: "f00ba4" })) },
    [KORE],
  );
  await commitResult(deps, COMMIT_INPUT);
  expect(runner.keys).toEqual([COMMIT_COMMAND]);
});

it("returns the commit id that kore commit prints", async () => {
  const replies = {
    [COMMIT_COMMAND]: ok(JSON.stringify({ commit: "f00ba4" })),
  };
  const { deps, runner } = depsFor(replies, [KORE]);
  expect(await commitResult(deps, COMMIT_INPUT)).toBe("f00ba4");
  expect(runner.keys).toHaveLength(1);
});

it("runs the kore commit with the commit hooks off, and never with no-verify", async () => {
  const replies = {
    [COMMIT_COMMAND]: ok(JSON.stringify({ commit: "f00ba4" })),
  };
  const { deps, runner } = depsFor(replies, [KORE]);
  await commitResult(deps, COMMIT_INPUT);
  const env = runner.envs.get(runner.keys[0] ?? "");
  expect(env?.["GIT_CONFIG_KEY_0"]).toBe("core.hooksPath");
  expect(env?.["GIT_CONFIG_VALUE_0"]).toBe("/dev/null");
  expect(runner.keys.join(" ")).not.toContain("--no-verify");
});

it("refuses a kore commit that prints no commit id, so nothing is pushed", async () => {
  const replies = {
    [COMMIT_COMMAND]: ok("not json"),
  };
  const { deps } = depsFor(replies, [KORE]);
  await expect(commitResult(deps, COMMIT_INPUT)).rejects.toThrow(
    "kore ticket-result commit printed no commit id, so nothing was pushed; check the worktree with git -C <worktree> log -1, then rerun.",
  );
});
