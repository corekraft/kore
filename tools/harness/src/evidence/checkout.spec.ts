import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import { FakeRunner, type FakeResponse } from "../testing/index.js";
import {
  addCheckout,
  checkoutDir,
  removeCheckout,
  runCommands,
} from "./checkout.js";

vi.mock("../cli/index.js", () => ({ run: vi.fn() }));

const SITE = { pr: 2195, root: "/repo" };
const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const DIR = "/repo/.kore/evidence/pr-2195-0123456789ab";

describe("checkoutDir names a checkout by its pull request and commit", () => {
  it("places a head checkout under the evidence directory, named by PR and the commit's first twelve characters", () => {
    expect(checkoutDir(SITE, "", COMMIT)).toBe(DIR);
  });

  it("places a merge-base checkout beside it, under a base- name", () => {
    expect(checkoutDir(SITE, "base-", COMMIT)).toBe(
      "/repo/.kore/evidence/pr-2195-base-0123456789ab",
    );
  });
});

describe("addCheckout and removeCheckout add and remove a detached checkout in the root", () => {
  it("adds a detached checkout of the commit at the directory, from the root", async () => {
    const runner = new FakeRunner();
    await addCheckout(runner, SITE, DIR, COMMIT, "head");
    expect(runner.calls).toEqual([
      {
        command: "git",
        args: ["worktree", "add", "--detach", DIR, COMMIT],
        options: { cwd: "/repo" },
      },
    ]);
  });

  it("names the commit, the PR and how to recover when the checkout cannot be added", async () => {
    const runner = new FakeRunner([
      {
        match: (command, args) => command === "git" && args[1] === "add",
        result: { code: 128, stderr: "bad object" },
      },
    ]);
    const failure = await addCheckout(runner, SITE, DIR, COMMIT, "merge base")
      .then(() => undefined)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(JudgeError);
    expect(failure).toMatchObject({
      message: `Cannot check out the merge base 0123456789ab of PR #2195: bad object. Fetch the merge base commit into this checkout, or remove a stale checkout at ${DIR} with git worktree remove --force, then rerun harness pr evidence.`,
    });
  });

  it("removes the checkout at the directory, forced, from the root", async () => {
    const runner = new FakeRunner();
    await removeCheckout(runner, SITE, DIR);
    expect(runner.calls).toEqual([
      {
        command: "git",
        args: ["worktree", "remove", "--force", DIR],
        options: { cwd: "/repo" },
      },
    ]);
  });
});

describe("runCommands runs each command in order, with its stderr in its output", () => {
  const command = (text: string, result: Partial<FakeResponse["result"]>) => ({
    match: (name: string, args: readonly string[]) =>
      name === "bash" &&
      args[1] === `exec 2>&1\nexport CLAUDE_PROJECT_DIR='${DIR}'\n${text}`,
    result,
  });

  it("returns each command's exit code and its stdout and stderr together, in the order given", async () => {
    const runner = new FakeRunner([
      command("npm test", { stdout: "ok\n", stderr: "warn\n", code: 0 }),
      command("npm run lint", { stdout: "", stderr: "bad\n", code: 2 }),
    ]);
    const runs = await runCommands(runner, DIR, ["npm test", "npm run lint"]);
    expect(runs).toEqual([
      { command: "npm test", code: 0, output: "ok\nwarn\n" },
      { command: "npm run lint", code: 2, output: "bad\n" },
    ]);
    expect(runner.calls.map((call) => call.options?.cwd)).toEqual([DIR, DIR]);
  });

  it("points CLAUDE_PROJECT_DIR at the checkout before the command, quoted for the shell", async () => {
    const runner = new FakeRunner();
    await runCommands(runner, "/repo/it's here", ["npm test"]);
    expect(runner.calls[0]?.args[1]).toBe(
      "exec 2>&1\nexport CLAUDE_PROJECT_DIR='/repo/it'\\''s here'\nnpm test",
    );
  });

  it("runs nothing when no command is given", async () => {
    const runner = new FakeRunner();
    expect(await runCommands(runner, DIR, [])).toEqual([]);
    expect(runner.calls).toEqual([]);
  });
});
