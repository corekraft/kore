import { describe, expect, test } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";
import { runSecretsApiProof } from "./secrets-api-proof-run.live.js";

const root = "/work/kore";
const runId = "0123456789ab";

function ok(): RunResult {
  return { stdout: "", stderr: "", code: 0 };
}

function raceDouble() {
  const calls: string[] = [];
  let anotherRunsNamespace = false;
  const runner: Runner = {
    async run(command, args, options) {
      calls.push([command, ...args].join(" "));
      if (command !== "kubectl") {
        return ok();
      }
      if (args[2] === "create" && options?.input?.includes('"Namespace"')) {
        anotherRunsNamespace = true;
        return {
          stdout: "",
          stderr:
            'Error from server (AlreadyExists): namespaces "secrets-api-proof" already exists',
          code: 1,
        };
      }
      if (args[2] === "get" && args[3] === "namespace") {
        return anotherRunsNamespace
          ? {
              stdout: JSON.stringify({
                metadata: { name: "secrets-api-proof", labels: {} },
              }),
              stderr: "",
              code: 0,
            }
          : {
              stdout: "",
              stderr:
                'Error from server (NotFound): namespaces "secrets-api-proof" not found',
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
    anotherRunsNamespace: () => anotherRunsNamespace,
  };
}

describe("the cleanup of the secrets API proof, when another run made the namespace", () => {
  test("leaves a namespace that another run made under the same name, when its create fails", async () => {
    const double = raceDouble();
    await expect(
      runSecretsApiProof({
        runner: double.runner,
        root,
        files: double.files,
        report: () => {},
        runId,
      }),
    ).rejects.toThrow(/does not carry the label/);
    expect(
      double.calls.filter((line) => line.includes("delete namespace")),
    ).toEqual([]);
    expect(double.anotherRunsNamespace()).toBe(true);
  });
});
