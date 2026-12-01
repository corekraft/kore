import { vi, type MockedFunction } from "vitest";
import type { RunOptions, RunResult, Runner } from "../runtime/index.js";

/** A runner fake whose calls are recorded in `run.mock.calls`; each reply comes from the command and its arguments. */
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

/** A successful reply carrying the given stdout. */
export const ok = (stdout = ""): Partial<RunResult> => ({ stdout });

/** A failed reply carrying the given stderr. */
export const failed = (stderr: string): Partial<RunResult> => ({
  code: 1,
  stderr,
});
