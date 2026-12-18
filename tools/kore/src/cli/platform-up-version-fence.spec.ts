import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import {
  composePlatformDelivery,
  platformUp,
  platformUpGated,
} from "../platform/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { fakeContext, fakeRepository, parsedArgs } from "./cli-support.js";
import { platformUpAction } from "./platform-up-action.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));
vi.mock("../platform/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../platform/index.js")>()),
  composePlatformDelivery: vi.fn(),
  platformUp: vi.fn(),
  platformUpGated: vi.fn(),
}));

const RECORDED = "3333333333333333333333333333333333333333";
const RUN_COMMIT = "2222222222222222222222222222222222222222";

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

type Cluster = {
  record?: string;
  recordState?: "missing" | "unreachable";
  helmState?: "unreachable";
  releases?: string;
  checkoutHasRecord?: boolean;
};

const nonprodCatalog = {
  components: [{ kind: "chart", name: "gateway", namespace: "kore-system" }],
};

function nonprodRepository(): Repository {
  return {
    ...fakeRepository({ name: "nonprod", kubeContext: "kore-nonprod" }),
    catalog: nonprodCatalog,
  } as unknown as Repository;
}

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
      throw failure("git", args, "");
    }
    return ok();
  }
  throw unexpectedCall("git", args);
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

function scriptedRunner(cluster: Cluster) {
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command === "git") {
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

function fenceOn(on: boolean, repository: Repository): void {
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) =>
      on &&
      environment === repository.environment &&
      flag === "platform-up-version-fence",
  );
}

async function refusalOf(promise: Promise<void>): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(Error);
  return (error as Error).message;
}

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(composePlatformDelivery).mockImplementation(
    async (repository) => repository,
  );
  vi.mocked(platformUpGated).mockImplementation(async ({ up }) => {
    await up({ onHost: false });
  });
});

test("refuses platform up from a checkout without the recorded commit, and names both commits and the fetch fix", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const { runner } = scriptedRunner({
    record: RECORDED,
    checkoutHasRecord: false,
  });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository,
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  );
  expect(message).toBe(
    `this checkout is at ${RUN_COMMIT}, which does not contain ${RECORDED}, the commit that nonprod records as applied. platform up refuses it, so it does not roll nonprod back. Fetch main with git fetch origin main, then rerun platform up from a checkout at or after ${RECORDED}.`,
  );
  expect(platformUpGated).not.toHaveBeenCalled();
  expect(platformUp).not.toHaveBeenCalled();
});

test("refuses a missing record on a cluster with kore-owned releases, and names the record-reset fix", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const { runner } = scriptedRunner({
    recordState: "missing",
    releases: JSON.stringify([{ name: "gateway", namespace: "kore-system" }]),
  });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository,
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  );
  expect(message).toBe(
    "the record kore-platform-version in kore-system is missing on nonprod, which already holds kore-owned releases. The version fence cannot tell which commit was applied. Ask the release owner for the record-reset step, then rerun platform up.",
  );
  expect(platformUpGated).not.toHaveBeenCalled();
});

test("refuses platform up when kubectl cannot reach the cluster, and names the kubeconfig fix", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const { runner } = scriptedRunner({ recordState: "unreachable" });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository,
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  );
  expect(message).toBe(
    "kore-nonprod did not answer: kubectl --context kore-nonprod get configmap kore-platform-version failed: kubectl --context kore-nonprod --namespace kore-system get configmap kore-platform-version --output json --request-timeout=10s failed (1): The connection to the server was refused. platform up cannot check the version fence without the cluster. Check the kubeconfig context kore-nonprod and that the cluster answers, then rerun platform up.",
  );
  expect(platformUpGated).not.toHaveBeenCalled();
});

test("refuses platform up when the record is missing and helm list fails, and names the kubeconfig fix", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const { runner } = scriptedRunner({
    recordState: "missing",
    helmState: "unreachable",
  });
  const message = await refusalOf(
    platformUpAction(
      fakeContext({
        command: "platform",
        action: "up",
        repository,
        parsed: parsedArgs({}),
      }),
      runner,
    ),
  );
  expect(message).toBe(
    "helm list on kore-nonprod failed: helm list --all-namespaces --kube-context kore-nonprod --output json failed (1): Kubernetes cluster unreachable. platform up cannot check the version fence without the cluster. Check the kubeconfig context kore-nonprod and that the cluster answers, then rerun platform up.",
  );
  expect(platformUpGated).not.toHaveBeenCalled();
});

test("runs platform up with no git, kubectl or helm call while the version fence flag is off", async () => {
  const repository = nonprodRepository();
  fenceOn(false, repository);
  const { runner, run } = scriptedRunner({
    record: RECORDED,
    checkoutHasRecord: false,
  });
  await platformUpAction(
    fakeContext({
      command: "platform",
      action: "up",
      repository,
      parsed: parsedArgs({}),
    }),
    runner,
  );
  expect(run).not.toHaveBeenCalled();
  expect(platformUpGated).toHaveBeenCalledTimes(1);
});

test("prints that the version fence check did not run on local, and still runs platform up", async () => {
  const repository = fakeRepository({ name: "local" });
  fenceOn(true, repository);
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const { runner, run } = scriptedRunner({});
  await platformUpAction(
    fakeContext({
      command: "platform",
      action: "up",
      repository,
      parsed: parsedArgs({}),
    }),
    runner,
  );
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(
    "version fence check did not run on local: it checks only nonprod and prod. platform up goes on without it.",
  );
  expect(run).not.toHaveBeenCalled();
  expect(platformUpGated).toHaveBeenCalledTimes(1);
});

test("prints the no-record note on a nonprod cluster with no record and no kore-owned release, and still runs platform up", async () => {
  const repository = nonprodRepository();
  fenceOn(true, repository);
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  const { runner } = scriptedRunner({ recordState: "missing", releases: "[]" });
  await platformUpAction(
    fakeContext({
      command: "platform",
      action: "up",
      repository,
      parsed: parsedArgs({}),
    }),
    runner,
  );
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(
    "no record kore-platform-version in kore-system on nonprod: the first record comes with the write of the next stage, and platform up goes on.",
  );
  expect(platformUpGated).toHaveBeenCalledTimes(1);
});
