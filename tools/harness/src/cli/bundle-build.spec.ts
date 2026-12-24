import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { BundleBuild, bundleBuildCommand } from "./bundle-build.js";
import { fakeContext } from "./command-support.js";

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
      `git diff --name-only ${BASE} HEAD -- .claude`,
      `git diff --name-only ${BASE} HEAD -- .mcp.json`,
      `git ls-tree -r ${BASE} -- .claude`,
      `git diff --name-only ${BASE} HEAD -- ${RULE_PATHS.join(" ")}`,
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
      `The harness of the merge base ${BASE} did not build: Could not resolve esbuild. Check that npm can reach its registry, then rerun \`harness bundle build --worktree ${WT}\`. If the harness of main does not build, report it to owner-main.`,
    );
    expect(ran()).toContain(`git worktree remove --force ${SCRATCH}`);
  });
});

describe("BundleBuild names the fix when git cannot remove the scratch checkout", () => {
  const PRUNE = `Run \`git worktree prune\`, remove the scratch folder ${SCRATCH}, then rerun \`harness bundle build --worktree ${WT}\`.`;

  it.each([["remove", `git worktree remove --force ${SCRATCH}`]])(
    "names git worktree prune and the scratch folder when git cannot %s the scratch checkout",
    async (_verb, command) => {
      fails(command, "fatal: locked");

      await expect(build().run(WT)).rejects.toThrow(PRUNE);
    },
  );

  it("keeps the build error, not the cleanup error, when the build and the removal both fail", async () => {
    fails(
      `node ${SCRATCH}/tools/harness/build.mjs ${OUTS}`,
      "Could not resolve esbuild",
    );
    fails(`git worktree remove --force ${SCRATCH}`, "fatal: locked");

    await expect(build().run(WT)).rejects.toThrow(
      `The harness of the merge base ${BASE} did not build: Could not resolve esbuild.`,
    );
    expect(stdout).toHaveBeenCalledWith(
      `git worktree failed in ${WT}: fatal: locked. Run \`git worktree prune\`, remove the scratch folder ${SCRATCH}, then rerun \`harness bundle build --worktree ${WT}\`.\n`,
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
    await expect(build().run(WT)).rejects.toThrow("did not build");

    failures.delete(key);
    await expect(build().run(WT)).resolves.toEqual({
      head: HEAD,
      bundle: BASE,
    });
  });
});

describe("harness bundle build's command prints its result and each refusal the way --json asks", () => {
  const prose = `Built the harness bundle in ${WT}: worktree HEAD ${HEAD}, bundle commit ${BASE}.\n`;
  it("prints the worktree HEAD and the bundle commit as one JSON object on stdout, and keeps the prose on stderr", async () => {
    const { context, deps, out, err } = fakeContext({
      json: true,
      options: { worktree: WT },
    });
    deps.runner = runner;

    expect(await bundleBuildCommand.run(context)).toBe(0);
    expect(out()).toBe(`${JSON.stringify({ head: HEAD, bundle: BASE })}\n`);
    expect(err()).toBe(prose);
  });

  it("prints only the prose on stdout without --json", async () => {
    const { context, deps, out } = fakeContext({
      json: false,
      options: { worktree: WT },
    });
    deps.runner = runner;

    expect(await bundleBuildCommand.run(context)).toBe(0);
    expect(out()).toBe(prose);
  });

  it("refuses a missing --worktree with exit 1, names the flag, and runs no command", async () => {
    const { context, deps, err, out } = fakeContext({ options: {} });
    deps.runner = runner;

    expect(await bundleBuildCommand.run(context)).toBe(1);
    expect(err()).toBe(
      "harness bundle build needs --worktree <path>, the worktree whose bundle to build. Run `harness bundle build --worktree <path>`.\n",
    );
    expect(out()).toBe("");
    expect(runner.run).not.toHaveBeenCalled();
  });

  it("prints a refusal as a JSON error object on stderr with --json, then the message, and exits 1", async () => {
    const { context, deps, err, out } = fakeContext({
      json: true,
      options: { worktree: WT },
    });
    answerGit(["status", "--porcelain"], " M src/a.ts\n");
    deps.runner = runner;
    const message = `The worktree at ${WT} has uncommitted changes, so no harness bundle is built for it. Commit or remove them, then rerun \`harness bundle build --worktree ${WT}\`.`;

    expect(await bundleBuildCommand.run(context)).toBe(1);
    expect(err()).toBe(`${JSON.stringify({ error: message })}\n${message}\n`);
    expect(out()).toBe("");
  });

  it("rethrows an error that is not a refusal, so a fault is not printed as a refusal", async () => {
    const { context, deps, err } = fakeContext({ options: { worktree: WT } });
    deps.runner = runner;
    runner.run.mockRejectedValueOnce(new Error("git ENOENT"));

    await expect(bundleBuildCommand.run(context)).rejects.toThrow("git ENOENT");
    expect(err()).toBe("");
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
