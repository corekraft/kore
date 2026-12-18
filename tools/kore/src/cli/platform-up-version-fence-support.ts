import { vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";

const GIT = "git";

export const RECORDED = "3333333333333333333333333333333333333333";
export const RUN_COMMIT = "2222222222222222222222222222222222222222";

const READ_RECORD = [
  "--context",
  "kore-nonprod",
  "--namespace",
  "kore-system",
  "get",
  "configmap",
  "kore-platform-version",
  "--output",
  "json",
  "--request-timeout=10s",
];
const LIST_RELEASES = [
  "list",
  "--all-namespaces",
  "--kube-context",
  "kore-nonprod",
  "--output",
  "json",
];
const FETCH_MAIN = ["fetch", "origin", "main"];
const READ_HEAD = ["rev-parse", "HEAD"];
const KNOWN_RECORD = ["cat-file", "-e", `${RECORDED}^{commit}`];
const RECORD_IS_ANCESTOR = [
  "merge-base",
  "--is-ancestor",
  RECORDED,
  RUN_COMMIT,
];

export type Cluster = {
  record?: string;
  recordState?: "missing" | "unreachable";
  helmState?: "unreachable";
  releases?: string;
  checkoutHasRecord?: boolean;
};

const ok = (stdout = ""): RunResult => ({ stdout, stderr: "", code: 0 });

function failure(command: string, args: readonly string[], stderr: string) {
  return new CommandError(command, args, { stdout: "", stderr, code: 1 });
}

function isCall(args: readonly string[], expected: readonly string[]): boolean {
  return JSON.stringify(args) === JSON.stringify(expected);
}

function unexpectedCall(command: string, args: readonly string[]): Error {
  return new Error(`unexpected ${command} call: ${command} ${args.join(" ")}`);
}

function answerGit(cluster: Cluster, args: readonly string[]): RunResult {
  if (isCall(args, FETCH_MAIN)) {
    return ok();
  }
  if (isCall(args, READ_HEAD)) {
    return ok(`${RUN_COMMIT}\n`);
  }
  if (isCall(args, KNOWN_RECORD)) {
    return ok();
  }
  if (isCall(args, RECORD_IS_ANCESTOR)) {
    if (cluster.checkoutHasRecord === false) {
      throw failure(GIT, args, "");
    }
    return ok();
  }
  throw unexpectedCall(GIT, args);
}

function answerKubectl(cluster: Cluster, args: readonly string[]): RunResult {
  if (!isCall(args, READ_RECORD)) {
    throw unexpectedCall("kubectl", args);
  }
  if (cluster.recordState === "unreachable") {
    throw failure("kubectl", args, "The connection to the server was refused");
  }
  if (cluster.recordState === "missing" || cluster.record === undefined) {
    throw failure(
      "kubectl",
      args,
      'Error from server (NotFound): configmaps "kore-platform-version" not found',
    );
  }
  return ok(JSON.stringify({ data: { commit: cluster.record } }));
}

function answerHelm(cluster: Cluster, args: readonly string[]): RunResult {
  if (!isCall(args, LIST_RELEASES)) {
    throw unexpectedCall("helm", args);
  }
  if (cluster.helmState === "unreachable") {
    throw failure("helm", args, "Kubernetes cluster unreachable");
  }
  return ok(cluster.releases ?? "[]");
}

export function scriptedRunner(cluster: Cluster) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command === GIT) {
      return answerGit(cluster, args);
    }
    if (command === "kubectl") {
      return answerKubectl(cluster, args);
    }
    if (command === "helm") {
      return answerHelm(cluster, args);
    }
    throw unexpectedCall(command, args);
  });
  return { runner: { run } as unknown as Runner, run };
}
