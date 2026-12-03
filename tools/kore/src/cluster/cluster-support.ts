import type { Mock } from "vitest";
import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import { CommandError, type RunResult, type Runner } from "../runtime/index.js";

export type Run = Runner["run"];

export function fakeRunner(
  reply: (command: string, args: readonly string[]) => string = () => "",
) {
  const run = vi.fn<Run>(async (command, args): Promise<RunResult> => ({
    stdout: reply(command, args),
    stderr: "",
    code: 0,
  }));
  return { runner: { run } as Runner, run };
}

export function commandLines(run: Mock<Run>): string[] {
  return run.mock.calls.map(([command, args]) => [command, ...args].join(" "));
}

export const pinnedK3s = "rancher/k3s:v1.37.2-k3s1@sha256:abc";

export function fakeRepository(
  environment: Record<string, unknown> = {},
  versions: Record<string, unknown> = { images: { k3s: pinnedK3s } },
): Repository {
  return {
    root: "/repo",
    versions,
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext: "k3d-kore-local",
      k3d: {
        clusterName: "kore-local",
        serviceCidr: "10.96.0.0/12",
        ports: [
          { hostAddress: "127.0.0.1", hostPort: 443, loadBalancerPort: 443 },
        ],
      },
      ...environment,
    },
  } as unknown as Repository;
}

export function k3dEntry(
  running: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name: "kore-local",
    token: "SECRET-TOKEN",
    serversCount: 1,
    serversRunning: running,
    agentsCount: 0,
    agentsRunning: 0,
    hasLoadBalancer: true,
    ...overrides,
  };
}

export function fakeK3d(
  running: number | undefined,
  overrides: Record<string, unknown> = {},
  namespace = "kube-system",
) {
  let state = running;
  let current = overrides;
  return fakeRunner((command, args) => {
    if (command === "k3d" && ["create", "start"].includes(args[1] ?? "")) {
      state = 1;
      current = {
        ...current,
        serversRunning: current["serversCount"] ?? 1,
        agentsRunning: current["agentsCount"] ?? 0,
      };
      return "";
    }
    if (command === "k3d" && args[1] === "list") {
      return JSON.stringify(
        state === undefined ? [] : [k3dEntry(state, current)],
      );
    }
    if (command === "docker") {
      throw new CommandError("docker", [...args], {
        stdout: "",
        stderr: "no such container",
        code: 1,
      });
    }
    if (args.includes("jsonpath={.metadata.name}")) {
      return namespace;
    }
    return "";
  });
}
