import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { harnessMergeCommand } from "./bump-checklist-merge-command.js";

function runnerReplying(stdout: string) {
  return {
    run: vi.fn(async () => ({ stdout, stderr: "", code: 0 })),
  } satisfies Runner & Record<string, unknown>;
}

test("merges a pull request by running the judge merge command through the runner", async () => {
  const runner = runnerReplying("");
  await harnessMergeCommand(runner).merge(42);
  expect(runner.run).toHaveBeenCalledTimes(1);
  expect(runner.run).toHaveBeenCalledWith("harness", ["judge", "merge", "42"]);
});

test("reads a pull request as merged only when GitHub reports its state as MERGED", async () => {
  const merged = runnerReplying("MERGED\n");
  expect(await harnessMergeCommand(merged).isMerged(42)).toBe(true);
  expect(merged.run).toHaveBeenCalledWith("gh", [
    "pr",
    "view",
    "42",
    "--json",
    "state",
    "--jq",
    ".state",
  ]);

  expect(await harnessMergeCommand(runnerReplying("OPEN\n")).isMerged(42)).toBe(
    false,
  );
});

test("lets a refused merge reach the caller with the judge's own message", async () => {
  const runner = {
    run: vi.fn(async () => {
      throw new Error("harness judge merge 42 failed (1): the head moved");
    }),
  } satisfies Runner & Record<string, unknown>;
  await expect(harnessMergeCommand(runner).merge(42)).rejects.toThrow(
    "harness judge merge 42 failed (1): the head moved",
  );
});
