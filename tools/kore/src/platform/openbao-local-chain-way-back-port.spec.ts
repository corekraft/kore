import { describe, expect, test } from "vitest";
import { RecordingRunner } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import { kubeWayBackPort } from "./openbao-local-chain-way-back.js";

describe("kubeWayBackPort: the cluster calls of the way back", () => {
  test("looks up the openbao release only in its namespace and on the chain's context", async () => {
    const runner = new RecordingRunner([
      { stdout: "openbao\n", stderr: "", code: 0 },
    ]);

    const exists = await kubeWayBackPort(new ProofCalls(runner)).releaseExists(
      "openbao",
      "openbao",
    );

    expect(exists).toBe(true);
    expect(runner.calls[0]?.args).toEqual([
      "list",
      "--namespace",
      "openbao",
      "--kube-context",
      "k3d-kore-local",
      "--filter",
      "^openbao$",
      "--short",
    ]);
  });

  test("uninstalls the release with a wait and a ten minute timeout, on the chain's context", async () => {
    const runner = new RecordingRunner([{ stdout: "", stderr: "", code: 0 }]);

    await kubeWayBackPort(new ProofCalls(runner)).uninstall(
      "openbao",
      "openbao",
    );

    expect(runner.calls[0]?.args).toEqual([
      "uninstall",
      "openbao",
      "--namespace",
      "openbao",
      "--kube-context",
      "k3d-kore-local",
      "--wait",
      "--timeout",
      "10m",
    ]);
  });
});
