import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository } from "./platform-support.js";

export const OLD_COMMIT = "1111111111111111111111111111111111111111";
export const RUN_COMMIT = "2222222222222222222222222222222222222222";
export const RECORD = "kore-platform-version";

export const lockDigests = [
  {
    asset: "platform-charts.lock.json",
    digest: `sha256:${"a".repeat(64)}`,
    signer: "release automation",
  },
];

export const fenceOn = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": true },
}) as unknown as Repository;

export const fenceOff = fakeRepository({
  name: "nonprod",
  kubeContext: "kore-nonprod",
  features: { "platform-up-version-fence": false },
}) as unknown as Repository;

export const localOn = fakeRepository({
  name: "local",
  kubeContext: "k3d-kore-local",
  features: { "platform-up-version-fence": true },
}) as unknown as Repository;

export const runInput = {
  commit: RUN_COMMIT,
  tag: "v0.72.0",
  lockDigests,
};

export type Stored = { resourceVersion: string; data: Record<string, string> };

export type Scenario = {
  record?: Stored;
  writeError?: "error" | "timeout";
};

type Cluster = { record: Stored | undefined; version: number };

export const ok = (stdout = "") => ({ stdout, stderr: "", code: 0 });

export function failure(args: readonly string[], stderr: string): CommandError {
  return new CommandError("kubectl", args, { stdout: "", stderr, code: 1 });
}

export const storedRecord = (generation: string): Stored => ({
  resourceVersion: "7",
  data: {
    commit: OLD_COMMIT,
    tag: "v0.71.0",
    lockDigests: "[]",
    generation,
  },
});

function literals(args: readonly string[]): Record<string, string> {
  const prefix = "--from-literal=";
  return Object.fromEntries(
    args
      .filter((arg) => arg.startsWith(prefix))
      .map((arg) => {
        const pair = arg.slice(prefix.length);
        const cut = pair.indexOf("=");
        return [pair.slice(0, cut), pair.slice(cut + 1)];
      }),
  );
}

const notFound = (args: readonly string[]) =>
  failure(
    args,
    `Error from server (NotFound): configmaps "${RECORD}" not found`,
  );

function answerGet(cluster: Cluster, args: readonly string[]) {
  if (cluster.record === undefined) {
    throw notFound(args);
  }
  return ok(
    JSON.stringify({
      metadata: { resourceVersion: cluster.record.resourceVersion },
      data: cluster.record.data,
    }),
  );
}

function answerCreate(cluster: Cluster, args: readonly string[]) {
  if (cluster.record !== undefined) {
    throw failure(
      args,
      `Error from server (AlreadyExists): configmaps "${RECORD}" already exists`,
    );
  }
  cluster.version += 1;
  cluster.record = {
    resourceVersion: String(cluster.version),
    data: literals(args),
  };
  return ok();
}

function answerPatch(cluster: Cluster, args: readonly string[]) {
  if (cluster.record === undefined) {
    throw notFound(args);
  }
  const patch = JSON.parse(args[args.indexOf("--patch") + 1] ?? "{}");
  if (patch.metadata.resourceVersion !== cluster.record.resourceVersion) {
    throw failure(
      args,
      `Operation cannot be fulfilled on configmaps "${RECORD}": the object has been modified; please apply your changes to the latest version and try again`,
    );
  }
  cluster.version += 1;
  cluster.record = {
    resourceVersion: String(cluster.version),
    data: patch.data,
  };
  return ok();
}

export function clusterRunner(scenario: Scenario) {
  const cluster: Cluster = { record: scenario.record, version: 100 };
  const run = vi.fn(async (command: string, args: readonly string[]) => {
    if (command !== "kubectl") {
      throw new Error(`unexpected call: ${command} ${args.join(" ")}`);
    }
    const verb = args[4];
    if (verb === "get") {
      return answerGet(cluster, args);
    }
    if (scenario.writeError === "error") {
      throw failure(args, "the server closed the connection");
    }
    if (scenario.writeError === "timeout") {
      throw failure(
        args,
        "Unable to connect to the server: net/http: request canceled (Client.Timeout exceeded while awaiting headers)",
      );
    }
    if (verb === "create") {
      return answerCreate(cluster, args);
    }
    if (verb === "patch") {
      return answerPatch(cluster, args);
    }
    throw new Error(`unexpected kubectl call: ${args.join(" ")}`);
  });
  return {
    runner: { run } as unknown as Runner,
    run,
    cluster,
  };
}
