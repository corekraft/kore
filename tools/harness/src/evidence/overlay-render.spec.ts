import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { RunOptions, RunResult, Runner } from "../runtime/index.js";
import { renderOverlay, type OverlayRender } from "./overlay-render.js";

interface FakeResponse {
  match: (command: string, args: readonly string[]) => boolean;
  result: Partial<RunResult>;
}

class FakeRunner implements Runner {
  readonly calls: {
    command: string;
    args: readonly string[];
    options: RunOptions | undefined;
  }[] = [];

  constructor(private readonly responses: readonly FakeResponse[] = []) {}

  run(
    command: string,
    args: readonly string[],
    options?: RunOptions,
  ): Promise<RunResult> {
    this.calls.push({ command, args, options });
    const hit = this.responses.find((r) => r.match(command, args));
    return Promise.resolve({ stdout: "", stderr: "", code: 0, ...hit?.result });
  }
}

vi.mock("./throwaway-admin.js", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  throwawayPasswordFor: vi.fn(() => Promise.resolve(undefined)),
  withStdinPipe: vi.fn((runner: Runner) => runner),
}));

const ROOT = "/repo";
const CLI = "/repo/tools/kore/dist/src/cli/cli.js";
const PR = 2198;
const BASE = "1111222233334444555566667777888899990000";
const HEAD = "0123456789abcdef0123456789abcdef01234567";
const BASE_DIR = "/repo/.kore/evidence/pr-2198-render-base-111122223333";
const HEAD_DIR = "/repo/.kore/evidence/pr-2198-render-head-0123456789ab";
const OUT = join(ROOT, ".kore", "evidence", `render-pr-${PR}-local`);

function input(): OverlayRender {
  return {
    pr: PR,
    root: ROOT,
    environment: "local",
    cli: CLI,
    environmentVariables: { PATH: "/usr/bin", KORE_ROOT: "/elsewhere" },
    base: { commit: BASE, dir: BASE_DIR },
    head: { commit: HEAD, dir: HEAD_DIR },
  };
}

function renderOf(
  side: "base" | "head",
  result: Partial<FakeResponse["result"]>,
): FakeResponse {
  return {
    match: (command, args) =>
      command === "node" &&
      args.includes("render") &&
      (args[args.indexOf("--output") + 1] ?? "").endsWith(`/${side}`),
    result,
  };
}

function diffOf(result: Partial<FakeResponse["result"]>): FakeResponse {
  return { match: (command) => command === "diff", result };
}

describe("renderOverlay renders an overlay at the merge base and at the head", () => {
  it("renders the environment offline in each checkout, with that checkout as the repository", async () => {
    const runner = new FakeRunner();

    await renderOverlay(runner, input());

    const renders = runner.calls.filter((call) => call.args.includes("render"));
    expect(renders).toHaveLength(2);
    expect(renders[0]).toMatchObject({
      command: "node",
      args: [
        CLI,
        "platform",
        "render",
        "--environment",
        "local",
        "--output",
        join(OUT, "base"),
        "--offline",
      ],
      options: {
        cwd: BASE_DIR,
        env: { PATH: "/usr/bin", KORE_ROOT: BASE_DIR },
      },
    });
    expect(renders[1]).toMatchObject({
      args: [
        CLI,
        "platform",
        "render",
        "--environment",
        "local",
        "--output",
        join(OUT, "head"),
        "--offline",
      ],
      options: {
        cwd: HEAD_DIR,
        env: { PATH: "/usr/bin", KORE_ROOT: HEAD_DIR },
      },
    });
  });

  it("never runs kubectl: the render is offline and touches no cluster", async () => {
    const runner = new FakeRunner();

    await renderOverlay(runner, input());

    expect(runner.calls.map((call) => call.command)).not.toContain("kubectl");
  });
});

describe("renderOverlay states an empty diff as byte-identical and a non-empty one as not met", () => {
  it("passes, and says the renders are byte-identical in its command, naming the environment and commits", async () => {
    const runner = new FakeRunner([diffOf({ code: 0 })]);

    const run = await renderOverlay(runner, input());

    expect(run.code).toBe(0);
    expect(run.command).toContain("byte-identical");
    expect(run.output).toContain("local");
    expect(run.output).toContain(BASE.slice(0, 12));
    expect(run.output).toContain(HEAD.slice(0, 12));
  });

  it("fails and shows the diff, and reports the contract profile not met, when the renders differ", async () => {
    const runner = new FakeRunner([
      diffOf({
        code: 1,
        stdout: "--- base/a.yaml\n+++ head/a.yaml\n-old\n+new\n",
      }),
    ]);

    const run = await renderOverlay(runner, input());

    expect(run.code).toBe(1);
    expect(run.command).toContain("not met");
    expect(run.command).not.toContain("byte-identical");
    expect(run.output).toContain("-old");
    expect(run.output).toContain("+new");
  });

  it("names no checkout path in what it states, since the PR body is public", async () => {
    const runner = new FakeRunner([
      diffOf({
        code: 1,
        stdout: "--- base/a.yaml\n+++ head/a.yaml\n",
      }),
    ]);

    const run = await renderOverlay(runner, input());
    const stated = `${run.command}\n${run.output}`;

    expect(stated).not.toContain(BASE_DIR);
    expect(stated).not.toContain(HEAD_DIR);
    expect(stated).not.toContain(ROOT);
  });
});

describe("renderOverlay reports a diff that cannot compare the renders as not met, not as a difference", () => {
  it("fails and names diff's stderr, without saying the renders differ, when diff exits 2", async () => {
    const runner = new FakeRunner([
      diffOf({
        code: 2,
        stderr: "diff: base: No such file or directory\n",
      }),
    ]);

    const run = await renderOverlay(runner, input());

    expect(run.code).toBe(1);
    expect(run.command).toContain("not met");
    expect(run.command).not.toContain("differ");
    expect(run.command).not.toContain("byte-identical");
    expect(run.output).toContain("diff: base: No such file or directory");
  });
});

describe("renderOverlay refuses to compare when a render cannot run", () => {
  it("fails at the merge base, naming it and the cause, and runs no diff", async () => {
    const runner = new FakeRunner([
      renderOf("base", { code: 1, stderr: "error: no such environment" }),
    ]);

    const run = await renderOverlay(runner, input());

    expect(run.code).toBe(1);
    expect(run.command).toContain("not met");
    expect(run.output).toContain("merge base");
    expect(run.output).toContain(BASE.slice(0, 12));
    expect(run.output).toContain("error: no such environment");
    expect(runner.calls.map((call) => call.command)).not.toContain("diff");
  });

  it("fails at the head, naming it and the cause, when only the head's render cannot run", async () => {
    const runner = new FakeRunner([
      renderOf("head", { code: 1, stderr: "error: parse failed" }),
    ]);

    const run = await renderOverlay(runner, input());

    expect(run.code).toBe(1);
    expect(run.output).toContain("at the head");
    expect(run.output).toContain("error: parse failed");
  });
});

describe("renderOverlay leaves no output behind", () => {
  it("clears its output directory before the renders and removes it after the diff", async () => {
    const runner = new FakeRunner([diffOf({ code: 0 })]);

    await renderOverlay(runner, input());

    const calls = runner.calls.map((call) => [call.command, ...call.args]);
    expect(calls[0]).toEqual(["rm", "-rf", "--", OUT]);
    expect(calls.at(-1)).toEqual(["rm", "-rf", "--", OUT]);
  });

  it("removes its output directory even when a render fails", async () => {
    const runner = new FakeRunner([
      renderOf("base", { code: 1, stderr: "error" }),
    ]);

    await renderOverlay(runner, input());

    const last = runner.calls.at(-1);
    expect(last?.command).toBe("rm");
    expect(last?.args).toEqual(["-rf", "--", OUT]);
  });
});
