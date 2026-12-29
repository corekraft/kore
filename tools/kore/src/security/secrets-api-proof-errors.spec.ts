import { afterEach, describe, expect, test, vi } from "vitest";
import type { RunResult, Runner } from "../runtime/index.js";
import {
  ProofCluster,
  expectOk,
  parseAnswer,
  redactValues,
} from "./secrets-api-proof-cluster.live.js";
import { preflight } from "./secrets-api-proof-preflight.live.js";
import type { ProofFiles } from "./secrets-api-proof-cluster.live.js";
import {
  configureOpenBao,
  installServer,
} from "./secrets-api-proof-steps.live.js";
import { proofNames } from "./secrets-api-proof.js";

const names = proofNames("0123456789ab");
const namespace = names.namespace;

const noFiles: ProofFiles = {
  async write() {},
  async read() {
    return "";
  },
  async entries() {
    return [];
  },
  async removeFile() {},
  async removeDir() {},
};

const clean = { root: "/work/kore", files: noFiles };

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

function runnerForLeftoverBinding(): Runner {
  return {
    async run(command, args) {
      if (
        command === "kubectl" &&
        args[2] === "get" &&
        args[3] === "namespace"
      ) {
        return {
          stdout: "",
          stderr: `Error from server (NotFound): namespaces "${namespace}" not found`,
          code: 1,
        };
      }
      if (command === "kubectl" && args[3] === "clusterrolebinding") {
        return answered("clusterrolebinding/b0\n");
      }
      return answered("");
    },
  };
}

function namespaceWith(labels: Record<string, string>): RunResult {
  return answered(JSON.stringify({ metadata: { name: namespace, labels } }));
}

function messageOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the errors of the secrets API proof name the next command", () => {
  test("names the context and the namespace in the command that reads the objects of a namespace that the proof did not make", async () => {
    const cluster = clusterAnswering(namespaceWith({}));
    await expect(preflight(cluster, names, clean)).rejects.toThrow(
      `kubectl --context k3d-kore-local get all -n ${namespace}`,
    );
  });

  test("names the label that a stopped run's objects carry, in the refusal of a namespace without it", async () => {
    const cluster = clusterAnswering(namespaceWith({}));
    await expect(preflight(cluster, names, clean)).rejects.toThrow(
      `app.kubernetes.io/part-of=${namespace}`,
    );
  });

  test("refuses to remove a stopped run's labelled objects unless the live lock is held, and names the command that holds it", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "");
    await expect(
      preflight(new ProofCluster(runnerForLeftoverBinding()), names, clean),
    ).rejects.toThrow("mise run secrets-api-proof");
  });

  test("tells the reader to ask the lead in the refusal of a namespace that exists, and names no namespace delete", async () => {
    const labels = [{}, { "app.kubernetes.io/part-of": namespace }];
    for (const value of labels) {
      const cluster = clusterAnswering(namespaceWith(value));
      const message = await preflight(cluster, names, clean).then(
        () => "",
        (error: unknown) =>
          error instanceof Error ? error.message : String(error),
      );
      expect(message).toMatch(/ask the lead/i);
      expect(message).not.toMatch(/delete namespace/i);
      expect(message).not.toMatch(/delete it/i);
    }
  });

  test("gives the caller's own next step in the error of a failed call, and no generic cluster check", () => {
    const message = messageOf(() =>
      expectOk(
        { stdout: "", stderr: "connection refused", code: 1 },
        `read the namespace ${namespace}`,
        "Read the namespace by hand with kubectl, then run the proof again.",
      ),
    );
    expect(message).toContain(
      "Read the namespace by hand with kubectl, then run the proof again.",
    );
    expect(message).not.toContain("cluster-info");
  });

  test("names the context and the namespace in the command that reads the proof client logs when the client answers nothing", () => {
    expect(() => parseAnswer("{}", namespace)).toThrow(
      `kubectl --context k3d-kore-local -n ${namespace} logs deployment/proof-client`,
    );
  });
});

describe("the errors of a refused store call carry the error text of the store and no secret", () => {
  test("names the context and the namespace in the command that reads the OpenBao logs when OpenBao refuses a call", async () => {
    const cluster = clusterAnswering(
      answered(JSON.stringify({ status: 503, body: "" })),
    );
    await expect(
      configureOpenBao(cluster, names, "root", "seeded", "policy"),
    ).rejects.toThrow(
      `kubectl --context k3d-kore-local -n ${namespace} logs deployment/openbao`,
    );
  });

  test("puts the error text of the store into a refusal, and no token and no value", async () => {
    const root = "root-under-test-7c21";
    const seeded = "seeded-under-test-3a92";
    const cluster = clusterAnswering(
      answered(
        JSON.stringify({
          status: 400,
          body: JSON.stringify({
            errors: [
              `the call with ${root} refused the value ${seeded}`,
              "permission denied",
            ],
          }),
        }),
      ),
    );
    const error = await configureOpenBao(
      cluster,
      names,
      root,
      seeded,
      "policy",
    ).then(
      () => "",
      (failure: unknown) =>
        failure instanceof Error ? failure.message : String(failure),
    );
    expect(error).toContain("permission denied");
    expect(error).toContain("[redacted]");
    expect(error).not.toContain(root);
    expect(error).not.toContain(seeded);
  });
});

describe("the server install failure prints no value", () => {
  test("replaces each made-up value in a log line with a fixed mark", () => {
    expect(
      redactValues("the value made-up-first-1 was read", ["made-up-first-1"]),
    ).toBe("the value [redacted] was read");
  });

  test("leaves a text unchanged when it holds none of the values", () => {
    expect(redactValues("no value here", ["made-up-first-1"])).toBe(
      "no value here",
    );
  });

  test("puts the pod state and the last log lines into the error, and no made-up value", async () => {
    const leaked = "made-up-seeded-0123abcd";
    const runner: Runner = {
      async run(command, args) {
        if (command === "helm") {
          return { stdout: "", stderr: `chart failed with ${leaked}`, code: 1 };
        }
        if (args.includes("pods")) {
          return answered("secrets-api-7d9f 0/1 CrashLoopBackOff 3");
        }
        return answered(`server stopped at its start ${leaked}`);
      },
    };
    const install = installServer(new ProofCluster(runner), names, {
      files: noFiles,
      root: "/work/kore",
      runDir: "/work/kore/.kore/report/run",
      values: [leaked],
    });
    const error = await install.then(
      () => "no error",
      (failure: unknown) =>
        failure instanceof Error ? failure.message : String(failure),
    );
    expect(error).toContain("secrets-api-7d9f 0/1 CrashLoopBackOff 3");
    expect(error).toContain("server stopped at its start");
    expect(error).not.toContain(leaked);
  });
});
