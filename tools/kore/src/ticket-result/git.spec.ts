import { expect, test } from "vitest";
import type { Runner, RunResult } from "../runtime/index.js";
import { git } from "./git.js";

class RecordingRunner implements Runner {
  readonly calls: { command: string; args: readonly string[] }[] = [];

  constructor(private readonly stdout: string) {}

  async run(command: string, args: readonly string[]): Promise<RunResult> {
    this.calls.push({ command, args });
    return { stdout: this.stdout, stderr: "", code: 0 };
  }
}

test("runs git in the given directory and returns its standard output", async () => {
  const runner = new RecordingRunner("abc123\n");

  const output = await git(runner, "/work/tree", ["rev-parse", "HEAD"]);

  expect(output).toBe("abc123\n");
  expect(runner.calls).toEqual([
    { command: "git", args: ["-C", "/work/tree", "rev-parse", "HEAD"] },
  ]);
});
