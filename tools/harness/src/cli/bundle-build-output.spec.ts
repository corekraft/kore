import { describe, expect, it, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { bundleBuildCommand } from "./bundle-build.js";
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
const PROSE = `Built the harness bundle in ${WT}: worktree HEAD ${HEAD}, bundle commit ${BASE}.\n`;

function runnerReplying(replies: Record<string, string>) {
  const answers: Record<string, string> = {
    "rev-parse --show-toplevel": `${WT}\n`,
    "rev-parse HEAD": `${HEAD}\n`,
    "merge-base HEAD origin/main": `${BASE}\n`,
    ...replies,
  };
  return {
    run: vi.fn<Runner["run"]>((command, args) =>
      Promise.resolve({
        code: 0,
        stdout: command === "git" ? (answers[args.join(" ")] ?? "") : "",
        stderr: "",
      }),
    ),
  };
}

describe("harness bundle build's command prints its result and each refusal the way --json asks", () => {
  it("prints the worktree HEAD, the bundle commit and an empty rules list as one JSON object on stdout, and keeps the prose on stderr", async () => {
    const { context, deps, out, err } = fakeContext({
      json: true,
      options: { worktree: WT },
    });
    deps.runner = runnerReplying({});

    expect(await bundleBuildCommand.run(context)).toBe(0);
    expect(out()).toBe(
      `${JSON.stringify({ head: HEAD, bundle: BASE, rules: [] })}\n`,
    );
    expect(err()).toBe(PROSE);
  });

  it("lists the changed rule files in the rules field of the JSON result", async () => {
    const { context, deps, out } = fakeContext({
      json: true,
      options: { worktree: WT },
    });
    deps.runner = runnerReplying({
      [`diff --name-only ${BASE} HEAD -- ${RULE_PATHS.join(" ")}`]:
        "AGENTS.md\n",
    });

    expect(await bundleBuildCommand.run(context)).toBe(0);
    expect(out()).toBe(
      `${JSON.stringify({ head: HEAD, bundle: BASE, rules: ["AGENTS.md"] })}\n`,
    );
  });

  it("prints only the prose on stdout without --json", async () => {
    const { context, deps, out } = fakeContext({
      json: false,
      options: { worktree: WT },
    });
    deps.runner = runnerReplying({});

    expect(await bundleBuildCommand.run(context)).toBe(0);
    expect(out()).toBe(PROSE);
  });

  it("refuses a missing --worktree with exit 1, names the flag, and runs no command", async () => {
    const { context, deps, err, out } = fakeContext({ options: {} });
    const runner = runnerReplying({});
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
    deps.runner = runnerReplying({ "status --porcelain": " M src/a.ts\n" });
    const message = `The worktree at ${WT} has uncommitted changes, so no harness bundle is built for it. Commit or remove them, then rerun \`harness bundle build --worktree ${WT}\`.`;

    expect(await bundleBuildCommand.run(context)).toBe(1);
    expect(err()).toBe(`${JSON.stringify({ error: message })}\n${message}\n`);
    expect(out()).toBe("");
  });

  it("rethrows an error that is not a refusal, so a fault is not printed as a refusal", async () => {
    const { context, deps, err } = fakeContext({ options: { worktree: WT } });
    const runner = runnerReplying({});
    deps.runner = runner;
    runner.run.mockRejectedValueOnce(new Error("git ENOENT"));

    await expect(bundleBuildCommand.run(context)).rejects.toThrow("git ENOENT");
    expect(err()).toBe("");
  });
});
