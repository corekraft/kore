import { describe, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  createToken,
  removeAccount,
  runInPod,
} from "./openbao-bootstrap-removal-kubectl.js";

function runnerAnswering(...stdouts: string[]) {
  const run = vi.fn();
  for (const stdout of stdouts) {
    run.mockResolvedValueOnce({ stdout, stderr: "", code: 0 });
  }
  return { run, runner: { run } as unknown as Runner };
}

describe("createToken", () => {
  test("asks kubectl for a token of the service account, with its audience and duration, in its namespace", async () => {
    const { run, runner } = runnerAnswering("token-value\n");

    await createToken(
      "k3d-kore-local",
      {
        serviceAccount: "credential-provider",
        namespace: "kore-credential-provider",
        audience: "openbao",
        duration: "900s",
      },
      runner,
    );

    expect(run).toHaveBeenCalledWith(
      "kubectl",
      [
        "--context",
        "k3d-kore-local",
        "--namespace",
        "kore-credential-provider",
        "create",
        "token",
        "credential-provider",
        "--audience",
        "openbao",
        "--duration",
        "900s",
      ],
      { capture: true },
    );
  });

  test("gives the token without its line end", async () => {
    const { runner } = runnerAnswering("token-value\n");

    const token = await createToken(
      "k3d-kore-local",
      {
        serviceAccount: "openbao-bootstrap",
        namespace: "openbao",
        audience: "openbao-bootstrap",
        duration: "900s",
      },
      runner,
    );

    expect(token).toBe("token-value");
  });
});

describe("runInPod", () => {
  test("runs the script in the OpenBao pod, and sends the token on stdin, never on the command line", async () => {
    const { run, runner } = runnerAnswering("ordinary_code=0\n");

    await runInPod("k3d-kore-local", "echo ok", "token-value", runner);

    expect(run).toHaveBeenCalledWith(
      "kubectl",
      [
        "--context",
        "k3d-kore-local",
        "--namespace",
        "openbao",
        "exec",
        "-i",
        "openbao-0",
        "--",
        "sh",
        "-c",
        "echo ok",
      ],
      { capture: true, input: "token-value\n" },
    );
    expect(run.mock.calls[0]?.[1]).not.toContain("token-value");
  });

  test("gives the states the script prints", async () => {
    const { runner } = runnerAnswering("ordinary_code=0\n");

    const states = await runInPod("k3d-kore-local", "echo ok", "t", runner);

    expect(states.get("ordinary_code")).toBe("0");
  });
});

describe("removeAccount", () => {
  test("deletes the account in the OpenBao namespace, then checks that it is gone", async () => {
    const { run, runner } = runnerAnswering("", "");

    await removeAccount("k3d-kore-local", runner);

    expect(run).toHaveBeenNthCalledWith(
      1,
      "kubectl",
      [
        "--context",
        "k3d-kore-local",
        "--namespace",
        "openbao",
        "delete",
        "serviceaccount",
        "openbao-bootstrap",
        "--ignore-not-found",
      ],
      { capture: true },
    );
    expect(run).toHaveBeenNthCalledWith(
      2,
      "kubectl",
      expect.arrayContaining([
        "get",
        "serviceaccount",
        "openbao-bootstrap",
        "--output",
        "name",
      ]),
      { capture: true },
    );
  });

  test("refuses to report the account removed while the check still finds it", async () => {
    const { runner } = runnerAnswering(
      "",
      "serviceaccount/openbao-bootstrap\n",
    );

    await expect(removeAccount("k3d-kore-local", runner)).rejects.toThrow(
      "The account openbao-bootstrap still exists in namespace openbao. Delete it, then run the removal again.",
    );
  });
});
