import type { RunResult, Runner } from "../runtime/index.js";
import {
  proofNamespace,
  proofPartOfKey,
  proofPartOfValue,
} from "./secrets-api-proof.js";

export interface FakeLeftovers {
  namespace?: "labelled" | "unlabelled";
  bindings?: number;
}

export interface FakeCluster {
  runner: Runner;
  calls: string[];
  namespace: () => "labelled" | "unlabelled" | "absent";
  bindings: () => number;
}

function answer(stdout = ""): RunResult {
  return { stdout, stderr: "", code: 0 };
}

function notFound(): RunResult {
  return {
    stdout: "",
    stderr: `Error from server (NotFound): namespaces "${proofNamespace}" not found`,
    code: 1,
  };
}

function namespaceJson(labelled: boolean): string {
  const labels = labelled ? { [proofPartOfKey]: proofPartOfValue } : {};
  return JSON.stringify({ metadata: { name: proofNamespace, labels } });
}

export function fakeCluster(leftovers: FakeLeftovers = {}): FakeCluster {
  const calls: string[] = [];
  let namespace: "labelled" | "unlabelled" | "absent" =
    leftovers.namespace ?? "absent";
  let bindings = leftovers.bindings ?? 0;

  function kubectl(rest: readonly string[]): RunResult {
    if (rest[0] === "get" && rest[1] === "namespace") {
      return namespace === "absent"
        ? notFound()
        : answer(namespaceJson(namespace === "labelled"));
    }
    if (rest[0] === "get" && rest[1] === "clusterrolebinding") {
      return answer(
        Array.from(
          { length: bindings },
          (_, index) => `clusterrolebinding/b${index}`,
        ).join("\n"),
      );
    }
    if (rest[0] === "delete" && rest[1] === "namespace") {
      namespace = "absent";
    }
    if (rest[0] === "delete" && rest[1] === "clusterrolebinding") {
      bindings = 0;
    }
    return answer();
  }

  const runner: Runner = {
    async run(command, args) {
      calls.push([command, ...args].join(" "));
      return command === "kubectl" ? kubectl(args.slice(2)) : answer();
    },
  };

  return {
    runner,
    calls,
    namespace: () => namespace,
    bindings: () => bindings,
  };
}
