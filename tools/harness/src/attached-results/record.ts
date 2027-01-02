const FULL_COMMIT = /^[0-9a-f]{40}$/;

export interface TestCounts {
  passed: number;
  failed: number;
  skipped: number;
}

export interface RunInput {
  commit: string;
  commands: string[];
  counts: TestCounts;
  endCode: number;
}

export type ResultOutcome = "passed" | "failed";

export interface AttachedResult extends RunInput {
  result: ResultOutcome;
}

function refuseUnlessFullCommit(commit: string): void {
  if (!FULL_COMMIT.test(commit)) {
    throw new Error(
      "No full commit in the result. Pass the 40-character hash that `git rev-parse HEAD` prints, not a branch name.",
    );
  }
}

function refuseUnlessCommand(commands: string[]): void {
  if (commands.length === 0) {
    throw new Error(
      "No command in the result. Pass each test command that the run ran, such as `mise run test-related <files>`.",
    );
  }
}

export function recordResult(run: RunInput): AttachedResult {
  refuseUnlessFullCommit(run.commit);
  refuseUnlessCommand(run.commands);
  const passed =
    run.endCode === 0 && run.counts.failed === 0 && run.counts.passed > 0;
  return { ...run, result: passed ? "passed" : "failed" };
}
