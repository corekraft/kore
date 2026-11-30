// Fixtures for write.spec.ts alone: a runner fake that replies from the command and its arguments.
import type { RunOptions, RunResult, Runner } from "../runtime/index.js";

export interface FakeResponse {
  match: (command: string, args: readonly string[]) => boolean;
  result: Partial<RunResult>;
}

// The testing barrel's FakeRunner, kept beside write.spec.ts: that barrel loads every fixture in the package, over this spec's budget (#2381).
export class FakeRunner implements Runner {
  readonly calls: {
    command: string;
    args: readonly string[];
    options: RunOptions | undefined;
  }[] = [];

  constructor(private readonly responses: readonly FakeResponse[]) {}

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
