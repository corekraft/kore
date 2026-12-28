import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import type { SubstrateFiles } from "./substrate-apply.js";
import type { GoldenClock } from "./substrate-golden.js";

export const root = "/repo";
export const approvedImage =
  "ghcr.io/corekraft/agent-runtime/service:0.1.0_f45ba4277f87@sha256:" +
  "b".repeat(64);
export const digestImage =
  "ghcr.io/corekraft/agent-runtime/service@sha256:" + "b".repeat(64);
export const renderedChart = [
  `apiVersion: v1
kind: ConfigMap
metadata:
  name: substrate-setup
  namespace: agent-runtime-substrate-setup
data:
  actor-template.json: '{"metadata":{"atespace":"agent-runtime","name":"sandbox-0123456789ab"}}'
`,
  `apiVersion: v1
kind: ConfigMap
metadata:
  name: golden-snapshot-digests
  namespace: agent-runtime-substrate-setup
`,
  `apiVersion: batch/v1
kind: CronJob
metadata:
  name: golden-digest-record
  namespace: ate-system
`,
].join("---\n");

export interface Cluster {
  owners: string[];
  storeWrites: boolean;
  sandboxApi: boolean;
  markerTemplate: string | undefined;
  ledgerReads: string[][];
  rendered: string;
  flagFile: string | undefined;
}

export const closedCluster = (): Cluster => ({
  owners: ["kore-no-bootstrap-owner"],
  storeWrites: false,
  sandboxApi: false,
  markerTemplate: undefined,
  ledgerReads: [[]],
  rendered: renderedChart,
  flagFile: undefined,
});

const notFoundError = (command: string, args: readonly string[]) =>
  new CommandError(command, args, {
    stdout: "",
    stderr: "Error from server (NotFound): not found",
    code: 1,
  } as RunResult);

export function fakeCluster(start: Partial<Cluster> = {}) {
  const state = { ...closedCluster(), ...start };
  const calls: string[] = [];
  const written = new Map<string, string>();
  const writes: [string, string][] = [];
  const files: SubstrateFiles = {
    read: (path) =>
      path.endsWith("/flags/agent-runtime.json") ? state.flagFile : undefined,
    write: (path, text) => {
      written.set(path, text);
      writes.push([path, text]);
    },
  };
  const runner: Runner = {
    run: vi.fn(async (command: string, args: readonly string[]) => {
      const line = [command, ...args].join(" ");
      calls.push(line);
      const stdout = answer(state, written, command, args, line);
      return { stdout, stderr: "", code: 0 } as RunResult;
    }),
  };
  return { state, calls, written, writes, files, runner };
}

export const renderedChartWithoutSetup = renderedChart
  .split("---\n")
  .slice(1)
  .join("---\n");

function answer(
  state: Cluster,
  written: Map<string, string>,
  command: string,
  args: readonly string[],
  line: string,
): string {
  if (command === "docker") {
    return "";
  }
  if (command === "helm") {
    return helm(state, written, args);
  }
  return kubectl(state, command, args, line);
}

function helm(
  state: Cluster,
  written: Map<string, string>,
  args: readonly string[],
): string {
  if (args[0] === "template") {
    return state.rendered;
  }
  if (args[0] === "get") {
    return JSON.stringify(
      args[2] === "kore-agent-substrate"
        ? {
            store: { substrateWrites: state.storeWrites },
            apiServer: { bootstrapOwners: state.owners },
          }
        : { flags: { "agent-runtime.sandbox-api": state.sandboxApi } },
    );
  }
  if (args[0] === "upgrade") {
    applyUpgrade(state, written, args);
  }
  return "";
}

function applyUpgrade(
  state: Cluster,
  written: Map<string, string>,
  args: readonly string[],
): void {
  const file = args[args.indexOf("--values") + 1] ?? "";
  const values = JSON.parse(written.get(file) ?? "{}") as {
    store?: { substrateWrites?: boolean };
    apiServer?: { bootstrapOwners?: string[] };
    flags?: Record<string, boolean>;
  };
  if (args[2] === "kore-agent-substrate") {
    state.storeWrites = values.store?.substrateWrites ?? state.storeWrites;
    state.owners = values.apiServer?.bootstrapOwners ?? state.owners;
  } else {
    state.sandboxApi = values.flags?.["agent-runtime.sandbox-api"] ?? false;
  }
}

function kubectl(
  state: Cluster,
  command: string,
  args: readonly string[],
  line: string,
): string {
  if (line.includes("get configmap kore-local-golden-build")) {
    if (state.markerTemplate === undefined) {
      throw notFoundError(command, args);
    }
    return JSON.stringify({ data: { templateName: state.markerTemplate } });
  }
  if (line.includes("get configmap kore-local-golden-run")) {
    throw notFoundError(command, args);
  }
  if (line.includes("get configmap golden-snapshot-digests")) {
    const reads = state.ledgerReads;
    const uris = reads.length > 1 ? reads.shift() : reads[0];
    const snapshots = (uris ?? []).map((snapshotUri) => ({ snapshotUri }));
    return JSON.stringify({
      data: { "digests.json": JSON.stringify({ version: 1, snapshots }) },
    });
  }
  if (line.includes("get endpointslice/kubernetes")) {
    return "10.0.0.1 TCP/6443 ";
  }
  return kubectlOther(state, command, args, line);
}

function kubectlOther(
  state: Cluster,
  command: string,
  args: readonly string[],
  line: string,
): string {
  if (line.includes("create configmap kore-local-golden-build")) {
    state.markerTemplate = /--from-literal=templateName=(\S+)/.exec(line)?.[1];
    return "";
  }
  if (line.includes("create job")) {
    return "";
  }
  if (line.includes("get job")) {
    return JSON.stringify({ status: { succeeded: 1 } });
  }
  if (line.includes("logs job/golden-digest-verify")) {
    return "result equal\n";
  }
  if (line.includes("logs job/")) {
    return "";
  }
  if (line.includes("get pvc")) {
    throw notFoundError(command, args);
  }
  if (line.includes("get nodes")) {
    return JSON.stringify({ items: [{ metadata: { name: "node-a" } }] });
  }
  if (line.includes("get pods")) {
    return JSON.stringify({
      items: [
        {
          spec: {
            containers: [
              {
                name: "ate-api-server",
                args: state.owners.map(
                  (owner) => `--authz-bootstrap-owners=${owner}`,
                ),
              },
            ],
          },
        },
      ],
    });
  }
  if (line.includes("get pod ate-golden-store-0")) {
    const key = state.storeWrites ? "s3-open.json" : "s3-closed.json";
    return JSON.stringify({
      spec: {
        volumes: [{ name: "rights", secret: { items: [{ key }] } }],
      },
    });
  }
  return "";
}

export function upRepository(
  environment: "local" | "nonprod" = "local",
  features: Record<string, boolean> = {
    "agent-substrate": true,
    "agent-runtime-service": true,
  },
): Repository {
  const local = environment === "local";
  const base = fakeRepository(
    {
      name: environment,
      provider: local ? "k3d" : "managed",
      kubeContext: local ? "k3d-kore-local" : "nonprod",
      k3d: local ? { clusterName: "kore-local" } : undefined,
      platform: { domain: "kore.internal", organizationId: "platform" },
      features,
    },
    root,
  );
  return {
    ...base,
    versions: { components: {} },
    catalog: {
      components: [
        fakeComponent({
          name: "kore-agent-substrate",
          kind: "local-chart",
          chart: "infra/charts/platform-substrate",
          namespace: "ate-system",
        }),
        fakeComponent({
          name: "kore-agent-runtime",
          kind: "local-chart",
          chart: "infra/charts/agent-runtime",
          namespace: "agent-runtime--nonprod",
        }),
      ],
    },
    approved: {
      images: [{ name: "agent-runtime-service", image: approvedImage }],
    },
  } as unknown as Repository;
}

export const fixedClock: GoldenClock = {
  now: () => 7,
  sleep: async () => undefined,
};
