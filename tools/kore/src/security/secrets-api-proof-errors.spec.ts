import { describe, expect, test } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import {
  ProofCluster,
  expectOk,
  parseAnswer,
} from "./secrets-api-proof-cluster.live.js";
import { configureOpenBao, preflight } from "./secrets-api-proof-steps.live.js";
import { proofNames } from "./secrets-api-proof.js";

const names = proofNames("0123456789ab");

function clusterAnswering(result: RunResult): ProofCluster {
  const runner: Runner = {
    async run() {
      return result;
    },
  };
  return new ProofCluster(runner);
}

function answered(stdout: string): RunResult {
  return { stdout, stderr: "", code: 0 };
}

describe("the errors of the secrets API proof name the next command", () => {
  test("names the context and the namespace in the command that reads the objects of a namespace a stopped run left", async () => {
    const cluster = clusterAnswering(answered("namespace/secrets-api-proof"));
    await expect(preflight(cluster, names)).rejects.toThrow(
      "kubectl --context k3d-kore-local get all -n secrets-api-proof",
    );
  });

  test("names the command that lists the cluster role bindings a stopped run left, and their name prefix", async () => {
    const cluster = clusterAnswering(answered("namespace/secrets-api-proof"));
    await expect(preflight(cluster, names)).rejects.toThrow(
      "kubectl --context k3d-kore-local get clusterrolebinding -o name",
    );
    await expect(preflight(cluster, names)).rejects.toThrow(
      "whose name starts with `secrets-api-proof-`",
    );
  });

  test("names the context in the command that checks the cluster when a call to it fails", () => {
    expect(() =>
      expectOk(
        { stdout: "", stderr: "connection refused", code: 1 },
        "read the namespace secrets-api-proof",
      ),
    ).toThrow("kubectl --context k3d-kore-local cluster-info");
  });

  test("names the context and the namespace in the command that reads the OpenBao logs when OpenBao refuses a call", async () => {
    const cluster = clusterAnswering(
      answered(JSON.stringify({ status: 503, body: "" })),
    );
    await expect(
      configureOpenBao(cluster, names, "root", "seeded", "policy"),
    ).rejects.toThrow(
      "kubectl --context k3d-kore-local -n secrets-api-proof logs deployment/openbao",
    );
  });

  test("names the context and the namespace in the command that reads the proof client logs when the client answers nothing", () => {
    expect(() => parseAnswer("{}")).toThrow(
      "kubectl --context k3d-kore-local -n secrets-api-proof logs deployment/proof-client",
    );
  });
});
