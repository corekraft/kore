import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps, CommandContext, RunResult } from "../runtime/index.js";
import { localFlagOn } from "./pr-open-review.js";
import { startReviewCommand } from "./start-review-command.js";

vi.mock("./pr-open-review.js", () => ({
  localFlagOn: vi.fn<(context: unknown, flag: string) => Promise<boolean>>(),
}));

const HEAD_A = "a".repeat(40);
const HEAD_B = "b".repeat(40);
const STATE = "/repo/.kore/state/start-review-42.txt";
const OK: RunResult = { stdout: "", stderr: "", code: 0 };

interface Setup {
  flag?: boolean;
  state?: string;
  head?: string | undefined;
  json?: boolean;
  kill?: RunResult;
}

function setup(options: Setup = {}) {
  vi.mocked(localFlagOn).mockResolvedValue(options.flag ?? true);
  const files = new Map<string, string>();
  if (options.state !== undefined) {
    files.set(STATE, options.state);
  }
  const out: string[] = [];
  const err: string[] = [];
  const run = vi.fn(
    (
      command: string,
      _args: readonly string[],
      _runOptions?: unknown,
    ): Promise<RunResult> =>
      Promise.resolve(command === "kill" && options.kill ? options.kill : OK),
  );
  const writeFile = vi.fn((): Promise<void> => Promise.resolve());
  const deps = {
    runner: { run },
    fs: {
      exists: (path: string) => Promise.resolve(files.has(path)),
      readFile: (path: string) => Promise.resolve(files.get(path) ?? ""),
      writeFile,
    },
    root: () => Promise.resolve("/repo"),
    env: {},
    stdout: (text: string) => out.push(text),
    stderr: (text: string) => err.push(text),
  } as unknown as CliDeps;
  const head = "head" in options ? options.head : HEAD_B;
  const context: CommandContext = {
    json: options.json ?? false,
    options: head === undefined ? {} : { head },
    operand: "42",
    deps,
  };
  return {
    context,
    run,
    writeFile,
    out: () => out.join(""),
    err: () => err.join(""),
  };
}

beforeEach(() => {
  vi.mocked(localFlagOn).mockReset();
});

describe("harness harness start-review: refusals and the flag", () => {
  it("refuses a head that is not 40 hex, and starts nothing", async () => {
    const { context, run, err } = setup({ head: "not-a-head" });

    expect(await startReviewCommand.run(context)).toBe(1);
    expect(err()).toBe(
      '--head must be 40 hex characters, not "not-a-head". Give the 40 hex head of the pushed commit: rerun `harness harness start-review 42 --head <40 hex>`.\n',
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a push with no --head, and names the flag to add", async () => {
    const { context, run, err } = setup({ head: undefined });

    expect(await startReviewCommand.run(context)).toBe(1);
    expect(err()).toBe(
      "No --head flag. Give the 40 hex head of the pushed commit: rerun `harness harness start-review 42 --head <40 hex>`.\n",
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("says nothing changed, and starts no process, while factory-merge is off", async () => {
    const { context, run, out, writeFile } = setup({ flag: false });

    expect(await startReviewCommand.run(context)).toBe(0);
    expect(out()).toBe(
      `factory-merge is off, so no review started for PR #42 at head ${HEAD_B}. Nothing changed.\n`,
    );
    expect(run).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });
});

describe("harness harness start-review: starting and stopping a review", () => {
  it("starts a detached review run that records its head and pid before the review runs", async () => {
    const { context, run, out } = setup();

    expect(await startReviewCommand.run(context)).toBe(0);
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "sh",
      [
        "-c",
        `mkdir -p .kore/state && echo "${HEAD_B} $$" > .kore/state/start-review-42.txt && exec node skills/bin/harness.mjs review run 42 >> .kore/state/start-review-42.log 2>&1`,
      ],
      { cwd: "/repo", detached: true },
    );
    expect(out()).toBe(`Started the review of PR #42 at head ${HEAD_B}.\n`);
  });
});

describe("harness harness start-review: stopping the old review", () => {
  it("stops the old review at the pid it recorded, then starts the new one", async () => {
    const { context, run, out } = setup({ state: `${HEAD_A} 4321\n` });

    expect(await startReviewCommand.run(context)).toBe(0);
    expect(run.mock.calls.map((call) => call[0])).toEqual(["kill", "sh"]);
    expect(run).toHaveBeenNthCalledWith(1, "kill", ["-TERM", "4321"], {
      cwd: "/repo",
    });
    expect(out()).toBe(
      `Stopped the review of head ${HEAD_A} first. Started the review of PR #42 at head ${HEAD_B}.\n`,
    );
  });

  it("refuses to stop an old review with no recorded pid, and starts nothing", async () => {
    const { context, run, err } = setup({ state: `${HEAD_A}\n` });

    expect(await startReviewCommand.run(context)).toBe(1);
    expect(err()).toBe(
      `The review of PR #42 at head ${HEAD_A} has no recorded pid in .kore/state/start-review-42.txt, so it cannot be stopped by its id. Ask the owner to stop that review, then rerun \`harness harness start-review 42 --head <40 hex>\` once that is done.\n`,
    );
    expect(run).not.toHaveBeenCalledWith(
      "sh",
      expect.anything(),
      expect.anything(),
    );
  });

  it("treats an old review whose pid has already exited as stopped, and starts the new one", async () => {
    const { context, run } = setup({
      state: `${HEAD_A} 4321\n`,
      kill: { stdout: "", stderr: "kill: (4321) - No such process", code: 1 },
    });

    expect(await startReviewCommand.run(context)).toBe(0);
    expect(run).toHaveBeenCalledWith(
      "sh",
      expect.anything(),
      expect.anything(),
    );
  });

  it("refuses when the old review cannot be signalled for another reason, and starts nothing", async () => {
    const { context, run, err } = setup({
      state: `${HEAD_A} 4321\n`,
      kill: { stdout: "", stderr: "Operation not permitted", code: 1 },
    });

    expect(await startReviewCommand.run(context)).toBe(1);
    expect(err()).toBe(
      "Could not stop the review of PR #42 at head " +
        `${HEAD_A} (pid 4321): Operation not permitted. Fix that, then rerun \`harness harness start-review 42 --head <40 hex>\` once that is done.\n`,
    );
    expect(run).not.toHaveBeenCalledWith(
      "sh",
      expect.anything(),
      expect.anything(),
    );
  });

  it("prints the result as one JSON object with --json", async () => {
    const { context, out } = setup({ json: true, state: `${HEAD_A} 4321\n` });

    expect(await startReviewCommand.run(context)).toBe(0);
    expect(JSON.parse(out())).toEqual({
      started: true,
      pr: 42,
      head: HEAD_B,
      stopped: HEAD_A,
    });
  });
});
