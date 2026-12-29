import { describe, expect, test } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import {
  claimedVolumes,
  deleteNamespace,
  deleteVolumes,
  removeRelease,
} from "./openbao-local-login-cleanup.js";
import { ProofCalls } from "./openbao-local-login-calls.js";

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

describe("deleteNamespace", () => {
  test("deletes the proof namespace in the proof context and waits for it to end", async () => {
    const { calls, lines } = calling(ok);

    await deleteNamespace(calls);

    expect(lines).toEqual([
      "kubectl --context k3d-kore-local delete namespace openbao --ignore-not-found --wait=true --timeout=10m",
    ]);
  });

  test("names the command and the error text of a namespace delete that fails", async () => {
    const { calls } = calling({
      stdout: "",
      stderr: "timed out waiting for the condition",
      code: 1,
    });

    await expect(deleteNamespace(calls)).rejects.toThrow(
      "kubectl delete namespace failed with exit code 1: timed out waiting for the condition",
    );
  });
});

describe("removeRelease", () => {
  test("uninstalls the proof release in the proof context", async () => {
    const { calls, lines } = calling(ok);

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

  test("names the exit code and the error text of an uninstall that fails for another reason", async () => {
    const { calls } = calling({ stdout: "", stderr: "timed out", code: 1 });

    await expect(removeRelease(calls)).rejects.toThrow(
      "helm uninstall failed with exit code 1: timed out",
    );
  });

  test("keeps a token out of the error text of an uninstall", async () => {
    const { calls } = calling({
      stdout: "",
      stderr: `denied with ${token}`,
      code: 1,
    });

    await expect(removeRelease(calls)).rejects.not.toThrow(token);
  });
});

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

  test("names no delete command when the list fails, because the keeping ending lists the volumes too", async () => {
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

describe("deleteVolumes", () => {
  test("deletes exactly the named volumes by name, in the proof context", async () => {
    const { calls, lines } = calling(ok);

    await deleteVolumes(calls, ["pvc-a", "pvc-b"]);

    expect(lines).toEqual([
      "kubectl --context k3d-kore-local delete persistentvolume pvc-a pvc-b --ignore-not-found",
    ]);
  });

  test("calls nothing when no volume is named", async () => {
    const { calls, lines } = calling(ok);

    await deleteVolumes(calls, []);

    expect(lines).toEqual([]);
  });

  test("names the command to find the volumes by hand when a delete fails", async () => {
    const { calls } = calling({ stdout: "", stderr: "forbidden", code: 1 });

    await expect(deleteVolumes(calls, ["pvc-a"])).rejects.toThrow(
      /kubectl delete persistentvolume failed with exit code 1: forbidden.*Find the volumes by hand with kubectl --context k3d-kore-local get persistentvolume/s,
    );
  });

  test("keeps a token out of the error text of a failed delete", async () => {
    const { calls } = calling({
      stdout: "",
      stderr: `denied with ${token}`,
      code: 1,
    });

    await expect(deleteVolumes(calls, ["pvc-a"])).rejects.not.toThrow(token);
  });
});
