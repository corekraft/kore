import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { BundleBuild } from "./bundle-build.js";

const WT = "/work/review-bundle-line";
const SCRATCH = "/tmp/harness-bundle-1";
const HEAD = "aaaa111122223333444455556666777788889999";
const BASE = "bbbb111122223333444455556666777788889999";
const OUTS = [
  `${WT}/skills/bin/harness.mjs`,
  `${WT}/skills/bin/hook-client.mjs`,
  `${WT}/skills/bin/host-update.mjs`,
].join(" ");

let runner: { run: ReturnType<typeof vi.fn<Runner["run"]>> };
let answers: Map<string, string>;
let failures: Map<string, RunResult>;
let stdout: ReturnType<typeof vi.fn<(text: string) => void>>;

function answerGit(args: string[], out: string) {
  answers.set(args.join(" "), out);
}

function build(scratch = SCRATCH) {
  return new BundleBuild({
    runner,
    env: {},
    scratch: () => Promise.resolve(scratch),
    stdout,
  });
}

function ran(): string[] {
  return runner.run.mock.calls.map(
    ([command, args]) => `${command} ${args.join(" ")}`,
  );
}

function nonGit(): string[] {
  return ran().filter((line) => !line.startsWith("git "));
}

beforeEach(() => {
  answers = new Map();
  failures = new Map();
  stdout = vi.fn<(text: string) => void>();
  runner = { run: vi.fn<Runner["run"]>() };
  answerGit(["rev-parse", "HEAD"], `${HEAD}\n`);
  answerGit(["merge-base", "HEAD", "origin/main"], `${BASE}\n`);
  runner.run.mockImplementation((command, args) => {
    const key = `${command} ${args.join(" ")}`;
    if (command === "git") {
      return Promise.resolve({
        code: 0,
        stdout: answers.get(args.join(" ")) ?? "",
        stderr: "",
      });
    }
    return Promise.resolve(
      failures.get(key) ?? { code: 0, stdout: "", stderr: "" },
    );
  });
});

describe("BundleBuild refuses a worktree it cannot build a bundle for", () => {
  it("refuses a worktree with uncommitted changes, and installs and builds nothing", async () => {
    answerGit(["status", "--porcelain"], " M src/a.ts\n");

    await expect(build().run(WT)).rejects.toThrow(
      `The worktree at ${WT} has uncommitted changes, so no harness bundle is built for it. Commit or remove them, then rerun \`harness bundle build --worktree ${WT}\`.`,
    );
    expect(nonGit()).toEqual([]);
  });

  it("refuses a head that changes .claude against main, names the files, and says to hold the head", async () => {
    answerGit(
      ["diff", "--name-only", BASE, "HEAD", "--", ".claude"],
      ".claude/agents/principles-review.md\n",
    );

    await expect(build().run(WT)).rejects.toThrow(
      "This head changes .claude against main (.claude/agents/principles-review.md), so the Reviewer would read its own definition from it. Hold this head for owner-main: report blocked to your lead, and build no bundle.",
    );
    expect(nonGit()).toEqual([]);
  });
});

describe("BundleBuild builds the bundle the review of this head needs", () => {
  it("builds in the worktree when the head leaves tools/harness as main has it, and reports both commits", async () => {
    const done = await build().run(WT);

    expect(ran()).toEqual([
      "git status --porcelain",
      "git rev-parse HEAD",
      "git merge-base HEAD origin/main",
      `git diff --name-only ${BASE} HEAD -- .claude`,
      `git diff --name-only ${BASE} HEAD -- tools/harness`,
      `npm ci --prefix ${WT}/tools/harness`,
      `node ${WT}/tools/harness/build.mjs ${OUTS}`,
    ]);
    expect(done).toEqual({ head: HEAD, bundle: HEAD });
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      `Built the harness bundle in ${WT}: worktree HEAD ${HEAD}, bundle commit ${HEAD}.\n`,
    );
  });

  it("builds the merge-base version in a scratch checkout when the head changes tools/harness, and removes the checkout", async () => {
    answerGit(
      ["diff", "--name-only", BASE, "HEAD", "--", "tools/harness"],
      "tools/harness/src/a.ts\n",
    );

    const done = await build().run(WT);

    expect(done).toEqual({ head: HEAD, bundle: BASE });
    expect(ran()).toContain(`git worktree add --detach ${SCRATCH} ${BASE}`);
    expect(ran()).toContain(`npm ci --prefix ${SCRATCH}/tools/harness`);
    expect(ran()).toContain(`node ${SCRATCH}/tools/harness/build.mjs ${OUTS}`);
    expect(ran()).toContain(`git worktree remove --force ${SCRATCH}`);
    expect(nonGit().some((line) => line.includes(`${WT}/tools/harness`))).toBe(
      false,
    );
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      `Built the harness bundle in ${WT}: worktree HEAD ${HEAD}, bundle commit ${BASE}.\n`,
    );
  });

  it("removes the scratch checkout, then names the failed build, when the build fails", async () => {
    answerGit(
      ["diff", "--name-only", BASE, "HEAD", "--", "tools/harness"],
      "tools/harness/src/a.ts\n",
    );
    failures.set(`node ${SCRATCH}/tools/harness/build.mjs ${OUTS}`, {
      code: 1,
      stdout: "",
      stderr: "Could not resolve esbuild",
    });

    await expect(build().run(WT)).rejects.toThrow(
      `The harness bundle did not build in ${SCRATCH}: Could not resolve esbuild. Fix that, then rerun \`harness bundle build --worktree ${WT}\`.`,
    );
    expect(ran()).toContain(`git worktree remove --force ${SCRATCH}`);
  });
});
