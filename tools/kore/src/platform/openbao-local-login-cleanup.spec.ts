import { describe, expect, test } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import {
  deleteNamespace,
  removeRelease,
} from "./openbao-local-login-cleanup.js";
import { ProofCalls } from "./openbao-local-login-calls.js";

function calling(result: RunResult): { calls: ProofCalls; lines: string[] } {
  const lines: string[] = [];
  const runner = {
    run: async (command: string, args: readonly string[]) => {
      lines.push([command, ...args].join(" "));
      if (result.code !== 0) {
        throw new CommandError(command, args, result);
      }
      return result;
    },
  } as unknown as Runner;
  return { calls: new ProofCalls(runner), lines };
}

describe("deleteNamespace", () => {
  test("deletes the proof namespace in the proof context and waits for it to end", async () => {
    const { calls, lines } = calling({ stdout: "", stderr: "", code: 0 });

    await deleteNamespace(calls);

    expect(lines).toEqual([
      "kubectl --context k3d-kore-local delete namespace openbao --ignore-not-found --wait=true --timeout=10m",
    ]);
  });
});

describe("removeRelease", () => {
  test("uninstalls the proof release in the proof context", async () => {
    const { calls, lines } = calling({ stdout: "", stderr: "", code: 0 });

    await removeRelease(calls);

    expect(lines).toEqual([
      "helm uninstall openbao --namespace openbao --kube-context k3d-kore-local --wait",
    ]);
  });

  test("treats a release that is already gone as removed", async () => {
    const { calls } = calling({
      stdout: "",
      stderr: "release: not found",
      code: 1,
    });

    await expect(removeRelease(calls)).resolves.toBeUndefined();
  });

  test("names the exit code of an uninstall that fails for another reason", async () => {
    const { calls } = calling({ stdout: "", stderr: "timed out", code: 1 });

    await expect(removeRelease(calls)).rejects.toThrow(
      "helm uninstall failed with exit code 1",
    );
  });
});
