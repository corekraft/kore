import { describe, expect, test } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";
import { openBaoImage, proofNames } from "./secrets-api-proof.js";
import { runSecretsApiProof } from "./secrets-api-proof-run.live.js";

const root = "/work/kore";
const runId = "0123456789ab";
const namespace = proofNames(runId).namespace;

function ok(): RunResult {
  return { stdout: "", stderr: "", code: 0 };
}

function raceDouble() {
  const calls: string[] = [];
  let unlabelledNamespace = false;
  let imported = false;
  const runner: Runner = {
    async run(command, args, options) {
      calls.push([command, ...args].join(" "));
      if (command === "k3d") {
        imported = true;
        return ok();
      }
      if (command === "docker") {
        return {
          stdout: imported
            ? `${openBaoImage}\ndocker.io/kore-proof/secrets-api:${runId}\n`
            : `${openBaoImage}\n`,
          stderr: "",
          code: 0,
        };
      }
      if (command !== "kubectl") {
        return ok();
      }
      if (args[2] === "create" && options?.input?.includes('"Namespace"')) {
        unlabelledNamespace = true;
        return {
          stdout: "",
          stderr: `Error from server (AlreadyExists): namespaces "${namespace}" already exists`,
          code: 1,
        };
      }
      if (args[2] === "get" && args[3] === "namespace") {
        return unlabelledNamespace
          ? {
              stdout: JSON.stringify({
                metadata: { name: namespace, labels: {} },
              }),
              stderr: "",
              code: 0,
            }
          : {
              stdout: "",
              stderr: `Error from server (NotFound): namespaces "${namespace}" not found`,
              code: 1,
            };
      }
      return ok();
    },
  };
  const files: ProofFiles = {
    async write() {},
    async read() {
      return 'path "kore-suborgs/data/proof/*" {}';
    },
    async entries() {
      return [];
    },
    async removeFile() {},
    async removeDir() {},
  };
  return {
    runner,
    files,
    calls,
    unlabelledNamespace: () => unlabelledNamespace,
  };
}

describe("the cleanup of the secrets API proof, when a namespace without the proof label holds the throwaway name", () => {
  test("leaves a namespace without the proof label that holds the throwaway name, when its own create fails", async () => {
    const double = raceDouble();
    await expect(
      runSecretsApiProof({
        runner: double.runner,
        root,
        files: double.files,
        report: () => {},
        runId,
      }),
    ).rejects.toThrow(new RegExp(`create the namespace ${namespace}`));
    expect(
      double.calls.filter((line) => line.includes("delete namespace")),
    ).toEqual([]);
    expect(double.unlabelledNamespace()).toBe(true);
  });
});
