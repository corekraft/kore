import { ProcessRunner, type Runner } from "../runtime/index.js";

export const chainCallDeadlineMs = 900_000;

const deadlinedCommands = new Set(["kubectl", "tofu"]);

function hasDeadline(command: string, args: readonly string[]): boolean {
  return deadlinedCommands.has(command) && !args.includes("port-forward");
}

export function withCallDeadline(
  inner: Runner,
  deadlineMs: number = chainCallDeadlineMs,
): Runner {
  return {
    run: (command, args, options) => {
      if (!hasDeadline(command, args)) {
        return inner.run(command, args, options);
      }
      const timeoutMs = Math.min(options?.timeoutMs ?? deadlineMs, deadlineMs);
      return inner.run(command, args, { ...options, timeoutMs });
    },
  };
}

export function chainRunner(): Runner {
  return withCallDeadline(new ProcessRunner());
}
