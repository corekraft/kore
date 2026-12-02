import { vi, type MockedFunction } from "vitest";
import type { RunOptions, RunResult, Runner } from "../runtime/index.js";

export interface FakeRunner {
  runner: Runner;
  run: MockedFunction<Runner["run"]>;
}

export function fakeRunner(
  reply: (
    command: string,
    args: readonly string[],
    options?: RunOptions,
  ) => Partial<RunResult>,
): FakeRunner {
  const run = vi.fn<Runner["run"]>(
    (command: string, args: readonly string[], options?: RunOptions) =>
      Promise.resolve({
        stdout: "",
        stderr: "",
        code: 0,
        ...reply(command, args, options),
      }),
  );
  return { runner: { run }, run };
}

export const ok = (stdout = ""): Partial<RunResult> => ({ stdout });

export const failed = (stderr: string): Partial<RunResult> => ({
  code: 1,
  stderr,
});
