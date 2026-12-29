import { describe, expect, test } from "vitest";
import { ProofCalls } from "./openbao-local-login-calls.js";
import { claimedVolumes } from "./openbao-local-login-cleanup.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";

const ok: RunResult = { stdout: "", stderr: "", code: 0 };
const token = ["hvs", "token", "secret"].join(".");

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

describe("claimedVolumes", () => {
  test("lists the volume names that the claims of namespace openbao bound", async () => {
    const { calls, lines } = calling({
      stdout: "pvc-a\npvc-b\n",
      stderr: "",
      code: 0,
    });

    await expect(claimedVolumes(calls)).resolves.toEqual(["pvc-a", "pvc-b"]);
    expect(lines[0]).toContain(
      "kubectl --context k3d-kore-local get persistentvolumeclaim --namespace openbao",
    );
  });

  test("lists no name when no claim of namespace openbao is bound", async () => {
    const { calls } = calling(ok);

    await expect(claimedVolumes(calls)).resolves.toEqual([]);
  });

  test("names the command to find the volumes by hand when the list fails", async () => {
    const { calls } = calling({ stdout: "", stderr: "forbidden", code: 1 });

    await expect(claimedVolumes(calls)).rejects.toThrow(
      /forbidden.*Find the volumes by hand with kubectl --context k3d-kore-local get persistentvolume/s,
    );
  });

  test("names no delete command when the list fails", async () => {
    const { calls } = calling({ stdout: "", stderr: "forbidden", code: 1 });

    await expect(claimedVolumes(calls)).rejects.not.toThrow(/delete/);
  });

  test("keeps a token out of the error text of a failed list", async () => {
    const { calls } = calling({
      stdout: "",
      stderr: `denied with ${token}`,
      code: 1,
    });

    await expect(claimedVolumes(calls)).rejects.not.toThrow(token);
  });
});
