import { vi, type MockedFunction } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";

export function fakeSigner(signer: string): {
  runner: Runner;
  run: MockedFunction<Runner["run"]>;
} {
  const run = vi.fn<Runner["run"]>(
    async (command, args): Promise<RunResult> => {
      if (command !== "cosign") {
        return { stdout: `sha256:${"0".repeat(64)}`, stderr: "", code: 0 };
      }
      const identity = args[args.indexOf("--certificate-identity") + 1];
      if (identity === signer) {
        return { stdout: "", stderr: "", code: 0 };
      }
      throw new CommandError(command, args, {
        stdout: "",
        stderr: `no signature by ${identity}`,
        code: 1,
      });
    },
  );
  return { runner: { run }, run };
}

export function identitiesChecked(
  run: MockedFunction<Runner["run"]>,
): string[] {
  const identities = run.mock.calls
    .filter(([command]) => command === "cosign")
    .map(([, args]) =>
      String(args[args.indexOf("--certificate-identity") + 1]),
    );
  return [...new Set(identities)];
}
