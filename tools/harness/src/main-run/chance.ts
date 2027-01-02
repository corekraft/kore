export type TestAttempt = "passed" | "failed";

export type RerunVerdict = "passed" | "chance-failure" | "failed";

export interface RerunResult {
  readonly verdict: RerunVerdict;
  readonly attempts: readonly TestAttempt[];
}

export async function runWithOneRerun(
  runTest: () => Promise<TestAttempt>,
): Promise<RerunResult> {
  const first = await runTest();
  if (first === "passed") {
    return { verdict: "passed", attempts: [first] };
  }
  const second = await runTest();
  if (second === "passed") {
    return { verdict: "chance-failure", attempts: [first, second] };
  }
  return { verdict: "failed", attempts: [first, second] };
}
