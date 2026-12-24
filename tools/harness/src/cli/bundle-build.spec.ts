import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { BundleBuild, bundleBuildCommand } from "./bundle-build.js";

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
let discard: ReturnType<typeof vi.fn<(path: string) => Promise<void>>>;

function answerGit(args: string[], out: string) {
  answers.set(args.join(" "), out);
}

function build(scratch = SCRATCH) {
  return new BundleBuild({
    runner,
    env: {},
    scratch: () => Promise.resolve(scratch),
    stdout,
    discard,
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
  discard = vi.fn<(path: string) => Promise<void>>(() => Promise.resolve());
  runner = { run: vi.fn<Runner["run"]>() };
  answerGit(["rev-parse", "HEAD"], `${HEAD}\n`);
  answerGit(["merge-base", "HEAD", "origin/main"], `${BASE}\n`);
  runner.run.mockImplementation((command, args) => {
    const key = `${command} ${args.join(" ")}`;
    const failed = failures.get(key);
    if (failed !== undefined) {
      return Promise.resolve(failed);
    }
    if (command === "git") {
      return Promise.resolve({
        code: 0,
        stdout: answers.get(args.join(" ")) ?? "",
        stderr: "",
      });
    }
    return Promise.resolve({ code: 0, stdout: "", stderr: "" });
  });
});

describe("BundleBuild refuses a head it cannot build a bundle for", () => {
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

  it("refuses a head that changes .mcp.json against main, names the file, and says to hold the head", async () => {
    answerGit(
      ["diff", "--name-only", BASE, "HEAD", "--", ".mcp.json"],
      ".mcp.json\n",
    );

    await expect(build().run(WT)).rejects.toThrow(
      "This head changes .mcp.json against main (.mcp.json), so the Reviewer would read its own definition from it. Hold this head for owner-main: report blocked to your lead, and build no bundle.",
    );
    expect(nonGit()).toEqual([]);
  });
});

describe("BundleBuild always builds the merge base's harness in a scratch checkout", () => {
  it("builds the merge base's version even when the head leaves tools/harness as main has it, bundle commit the merge base, and runs no npm or node in the worktree", async () => {
    const done = await build().run(WT);

    expect(ran()).toEqual([
      "git status --porcelain",
      "git rev-parse HEAD",
      "git merge-base HEAD origin/main",
      `git diff --name-only ${BASE} HEAD -- .claude`,
      `git diff --name-only ${BASE} HEAD -- .mcp.json`,
      `git diff --name-only ${BASE} HEAD -- AGENTS.md CLAUDE.md`,
      `git worktree add --detach ${SCRATCH} ${BASE}`,
      `npm ci --prefix ${SCRATCH}/tools/harness`,
      `node ${SCRATCH}/tools/harness/build.mjs ${OUTS}`,
      `git worktree remove --force ${SCRATCH}`,
    ]);
    expect(done).toEqual({ head: HEAD, bundle: BASE });
    expect(stdout).toHaveBeenCalledExactlyOnceWith(
      `Built the harness bundle in ${WT}: worktree HEAD ${HEAD}, bundle commit ${BASE}.\n`,
    );
    expect(
      runner.run.mock.calls
        .filter(([command]) => command === "npm" || command === "node")
        .map(([, , options]) => options?.cwd),
    ).toEqual([SCRATCH, SCRATCH]);
    expect(discard).not.toHaveBeenCalled();
  });

  it("prints one line that the Reviewer reads the rules of the head, and refuses nothing, when the head changes AGENTS.md or CLAUDE.md", async () => {
    answerGit(
      ["diff", "--name-only", BASE, "HEAD", "--", "AGENTS.md", "CLAUDE.md"],
      "AGENTS.md\n",
    );

    await expect(build().run(WT)).resolves.toEqual({
      head: HEAD,
      bundle: BASE,
    });
    expect(stdout).toHaveBeenNthCalledWith(
      1,
      "This head changes AGENTS.md against main, so the Reviewer reads the rules of the head.\n",
    );
  });

  it("removes the empty scratch folder and names git's reason when git cannot add the scratch checkout", async () => {
    failures.set(`git worktree add --detach ${SCRATCH} ${BASE}`, {
      code: 128,
      stdout: "",
      stderr: "fatal: 'x' already exists",
    });

    await expect(build().run(WT)).rejects.toThrow("fatal: 'x' already exists");
    expect(discard).toHaveBeenCalledExactlyOnceWith(SCRATCH);
    expect(ran()).not.toContain(`npm ci --prefix ${SCRATCH}/tools/harness`);
  });

  it("removes the scratch checkout, then names the failed build, when the build fails", async () => {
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

describe("harness bundle build tells the truth about the guard and about session spawn", () => {
  it("names the guard bundle in its effects, since the build writes it into the worktree beside harness.mjs", () => {
    expect(bundleBuildCommand.help.effects?.detail).toContain(
      "skills/bin/harness-guard.mjs",
    );
  });

  it("says session spawn does not yet take this bundle for a head that changes tools/harness", () => {
    const help = JSON.stringify(bundleBuildCommand.help);

    expect(help).toContain(
      "session spawn does not yet take this bundle for a head that changes tools/harness",
    );
    expect(help).not.toContain(
      "so the Reviewer of its head reads the harness of main: always",
    );
  });
});
