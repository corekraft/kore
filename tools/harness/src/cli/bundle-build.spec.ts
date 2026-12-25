import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { BundleBuild, bundleBuildCommand } from "./bundle-build.js";

vi.mock("node:fs/promises", () => ({
  mkdtemp: vi.fn(() => Promise.resolve(SCRATCH)),
  rm: vi.fn(() => Promise.resolve()),
}));

const WT = "/work/review-bundle-line";
const SCRATCH = "/tmp/harness-bundle-1";
const HEAD = "aaaa111122223333444455556666777788889999";
const BASE = "bbbb111122223333444455556666777788889999";
const RULE_PATHS = [":(glob)**/AGENTS.md", ":(glob)**/CLAUDE.md"];
const OUTS = ["harness", "hook-client", "host-update"]
  .map((name) => `${WT}/skills/bin/${name}.mjs`)
  .join(" ");

let runner: { run: ReturnType<typeof vi.fn<Runner["run"]>> };
let answers: Map<string, string>;
let failures: Map<string, RunResult>;
let stdout: ReturnType<typeof vi.fn<(text: string) => void>>;
let discard: ReturnType<typeof vi.fn<(path: string) => Promise<void>>>;

function answerGit(args: string[], out: string) {
  answers.set(args.join(" "), out);
}

function fails(command: string, stderr: string) {
  failures.set(command, { code: 1, stdout: "", stderr });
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
  answerGit(["rev-parse", "--show-toplevel"], `${WT}\n`);
  answerGit(["rev-parse", "HEAD"], `${HEAD}\n`);
  answerGit(["merge-base", "HEAD", "origin/main"], `${BASE}\n`);
  runner.run.mockImplementation((command, args) => {
    const key = `${command} ${args.join(" ")}`;
    const failed = failures.get(key);
    if (failed !== undefined) {
      return Promise.resolve(failed);
    }
    const out = command === "git" ? (answers.get(args.join(" ")) ?? "") : "";
    return Promise.resolve({ code: 0, stdout: out, stderr: "" });
  });
});

describe("BundleBuild refuses a head it cannot build a bundle for", () => {
  it("refuses a worktree path that is a folder inside its checkout, names the checkout root, and builds nothing", async () => {
    await expect(build().run(`${WT}/tools`)).rejects.toThrow(
      `${WT}/tools is inside the checkout at ${WT}, not its root. The build compares paths from the root, so it would miss a changed definition. Run \`harness bundle build --worktree ${WT}\`.`,
    );
    expect(nonGit()).toEqual([]);
  });

  it("refuses a worktree with uncommitted changes, and installs and builds nothing", async () => {
    answerGit(["status", "--porcelain"], " M src/a.ts\n");

    await expect(build().run(WT)).rejects.toThrow(
      `The worktree at ${WT} has uncommitted changes, so no harness bundle is built for it. Commit or remove them, then rerun \`harness bundle build --worktree ${WT}\`.`,
    );
    expect(nonGit()).toEqual([]);
  });

  it.each([
    [".claude", ".claude/agents/principles-review.md"],
    [".mcp.json", ".mcp.json"],
  ])(
    "refuses a head that changes %s against main, names the file, and says what the lead does",
    async (path, changed) => {
      answerGit(
        ["diff", "--name-only", BASE, "HEAD", "--", path],
        `${changed}\n`,
      );

      await expect(build().run(WT)).rejects.toThrow(
        `This head changes ${path} against main (${changed}), so the Reviewer would read its own definition from it. Hold this head and ask owner-main; build no bundle.`,
      );
      expect(nonGit()).toEqual([]);
    },
  );

  it("refuses a head that changes a folder a .claude symlink points to, names the folder, and builds nothing", async () => {
    answerGit(
      ["ls-tree", "-r", BASE, "--", ".claude"],
      "120000 blob 5e7c\t.claude/skills/add-command\n",
    );
    answerGit(["cat-file", "blob", "5e7c"], "../../skills/add-command\n");
    answerGit(
      ["diff", "--name-only", BASE, "HEAD", "--", "skills"],
      "skills/add-command/SKILL.md\n",
    );

    await expect(build().run(WT)).rejects.toThrow(
      "This head changes skills against main (skills/add-command/SKILL.md), so the Reviewer would read its own definition from it. Hold this head and ask owner-main; build no bundle.",
    );
    expect(nonGit()).toEqual([]);
  });
});

describe("BundleBuild always builds the merge base's harness in a scratch checkout", () => {
  it("builds the merge base's version even when the head leaves tools/harness as main has it, bundle commit the merge base, and runs no npm or node in the worktree", async () => {
    const done = await build().run(WT);

    expect(ran()).toEqual([
      "git rev-parse --show-toplevel",
      "git status --porcelain",
      "git rev-parse HEAD",
      "git merge-base HEAD origin/main",
      `git ls-tree -r ${BASE} -- .claude`,
      `git diff --name-only ${BASE} HEAD -- .claude`,
      `git diff --name-only ${BASE} HEAD -- .mcp.json`,
      `git diff --name-only ${BASE} HEAD -- ${RULE_PATHS.join(" ")}`,
      `git worktree add --detach ${SCRATCH} ${BASE}`,
      `npm ci --prefix ${SCRATCH}/tools/harness`,
      `node ${SCRATCH}/tools/harness/build.mjs ${OUTS}`,
      `git worktree remove --force ${SCRATCH}`,
    ]);
    expect(done).toEqual({ head: HEAD, bundle: BASE, rules: [] });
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
});

describe("BundleBuild tells the Reviewer about rule files in any folder of the head", () => {
  it("prints one line that the Reviewer reads the rules of the head, and refuses nothing, when the head changes AGENTS.md or CLAUDE.md", async () => {
    answerGit(
      ["diff", "--name-only", BASE, "HEAD", "--", ...RULE_PATHS],
      "AGENTS.md\n",
    );

    await expect(build().run(WT)).resolves.toEqual({
      head: HEAD,
      bundle: BASE,
      rules: ["AGENTS.md"],
    });
    expect(stdout).toHaveBeenNthCalledWith(
      1,
      "This head changes AGENTS.md against main, so the Reviewer reads the rules of the head.\n",
    );
  });

  it("prints the same line for a rule file in a subfolder, since the rules of the head apply there too", async () => {
    answerGit(
      ["diff", "--name-only", BASE, "HEAD", "--", ...RULE_PATHS],
      "tools/harness/CLAUDE.md\n",
    );

    await expect(build().run(WT)).resolves.toEqual({
      head: HEAD,
      bundle: BASE,
      rules: ["tools/harness/CLAUDE.md"],
    });
    expect(stdout).toHaveBeenNthCalledWith(
      1,
      "This head changes tools/harness/CLAUDE.md against main, so the Reviewer reads the rules of the head.\n",
    );
  });
});

describe("BundleBuild always builds the merge base's harness in a scratch checkout", () => {
  it("removes the empty scratch folder and names git's reason when git cannot add the scratch checkout", async () => {
    fails(
      `git worktree add --detach ${SCRATCH} ${BASE}`,
      "fatal: 'x' already exists",
    );

    await expect(build().run(WT)).rejects.toThrow("fatal: 'x' already exists");
    expect(discard).toHaveBeenCalledExactlyOnceWith(SCRATCH);
    expect(ran()).not.toContain(`npm ci --prefix ${SCRATCH}/tools/harness`);
  });

  it("removes the scratch checkout, then names the failed build, when the build fails", async () => {
    fails(
      `node ${SCRATCH}/tools/harness/build.mjs ${OUTS}`,
      "Could not resolve esbuild",
    );

    await expect(build().run(WT)).rejects.toThrow(
      `The harness of main at ${BASE} does not build: Could not resolve esbuild. Fix the cause shown, then rerun \`harness bundle build --worktree ${WT}\`. Report this to owner-main with this error.`,
    );
    expect(ran()).toContain(`git worktree remove --force ${SCRATCH}`);
  });
});

describe("BundleBuild names the fix when git cannot remove the scratch checkout", () => {
  const PRUNE = `Remove the scratch folder ${SCRATCH}, run \`git worktree prune\`, then rerun \`harness bundle build --worktree ${WT}\`.`;

  it("names git worktree prune and the scratch folder when git cannot remove the scratch checkout", async () => {
    fails(`git worktree remove --force ${SCRATCH}`, "fatal: locked");

    await expect(build().run(WT)).rejects.toThrow(PRUNE);
  });

  it("keeps the build error, not the cleanup error, when the build and the removal both fail", async () => {
    fails(
      `node ${SCRATCH}/tools/harness/build.mjs ${OUTS}`,
      "Could not resolve esbuild",
    );
    fails(`git worktree remove --force ${SCRATCH}`, "fatal: locked");

    await expect(build().run(WT)).rejects.toThrow(
      `The harness of main at ${BASE} does not build: Could not resolve esbuild.`,
    );
    expect(stdout).toHaveBeenCalledWith(
      `git worktree failed in ${WT}: fatal: locked. Remove the scratch folder ${SCRATCH}, run \`git worktree prune\`, then rerun \`harness bundle build --worktree ${WT}\`.\n`,
    );
  });
});

describe("BundleBuild is safe to run again", () => {
  it("gives the same result on a second run, and builds the scratch checkout again", async () => {
    const first = await build().run(WT);
    const second = await build().run(WT);

    expect(second).toEqual(first);
    expect(ran().filter((line) => line.startsWith("npm ci"))).toHaveLength(2);
  });

  it("builds again and succeeds when it is rerun after a build that failed", async () => {
    const key = `node ${SCRATCH}/tools/harness/build.mjs ${OUTS}`;
    fails(key, "Could not resolve esbuild");
    await expect(build().run(WT)).rejects.toThrow("does not build");

    failures.delete(key);
    await expect(build().run(WT)).resolves.toEqual({
      head: HEAD,
      bundle: BASE,
      rules: [],
    });
  });
});

describe("harness bundle build tells the truth about the guard and about session spawn", () => {
  it("names, in when, the refusal that a bundle does not match the merge base, for the flag on", () => {
    expect(bundleBuildCommand.help.when).toContain(
      "does not match the sources under tools/harness at the merge base",
    );
  });

  it("says the --json result has a rules list of the changed rule files, empty when none changed", () => {
    expect(JSON.stringify(bundleBuildCommand.help)).toContain(
      "rules lists the changed AGENTS.md or CLAUDE.md files, an empty list when none changed",
    );
  });

  it("names the guard bundle in its effects, since the build writes it into the worktree beside harness.mjs", () => {
    expect(bundleBuildCommand.help.effects?.detail).toContain(
      "skills/bin/harness-guard.mjs",
    );
  });

  it("says session spawn takes this bundle for a head that changes tools/harness while the flag spawn-bundle-merge-base is on, and refuses that head while it is off", () => {
    const help = JSON.stringify(bundleBuildCommand.help);

    expect(help).toContain(
      "session spawn takes this bundle for a head that changes tools/harness while the flag spawn-bundle-merge-base is on; while it is off, spawn refuses that head.",
    );
    expect(help).not.toContain("does not yet take this bundle");
    expect(help).toContain(
      "With the flag off, a bundle from mise run harness-build on that head passes",
    );
    expect(help).not.toContain(
      "so the Reviewer of its head reads the harness of main: always",
    );
  });
});
