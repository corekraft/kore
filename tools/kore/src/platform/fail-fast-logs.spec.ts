import { expect, test } from "vitest";
import { CommandError } from "../runtime/index.js";
import { notReadyPodLogs } from "./fail-fast-logs.js";
import { runnerFake } from "./gate-unit-support.js";

const base = ["--context", "k3d-kore-local", "--namespace", "registry-ns"];

function podOf(
  name: string,
  containers: { ready: boolean; restartCount?: number }[],
  phase = "Running",
  instance = "registry",
) {
  return {
    metadata: { name, labels: { "app.kubernetes.io/instance": instance } },
    status: {
      phase,
      containerStatuses: containers.map((status, index) => ({
        name: `container-${index}`,
        ready: status.ready,
        restartCount: status.restartCount ?? 0,
      })),
    },
  };
}

function clusterWith(
  pods: unknown[],
  logs: (args: readonly string[]) => string,
) {
  return runnerFake((_command, args) => {
    if (args.includes("pods")) {
      return { stdout: JSON.stringify({ items: pods }), stderr: "", code: 0 };
    }
    return { stdout: logs(args), stderr: "", code: 0 };
  });
}

test("a running pod with a container that is not ready has its last 20 log lines read, keyed by pod", async () => {
  const { run, runner } = clusterWith(
    [podOf("registry-1", [{ ready: false }])],
    () => "CREATE DATABASE denied",
  );

  await expect(notReadyPodLogs(runner, base, "registry")).resolves.toEqual(
    new Map([["registry-1", "CREATE DATABASE denied"]]),
  );
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      ...base,
      "logs",
      "registry-1",
      "--all-containers",
      "--prefix",
      "--tail",
      "20",
    ],
    { capture: true },
  );
});

test("a pod whose containers are all ready is not read for logs", async () => {
  const { run, runner } = clusterWith(
    [podOf("registry-1", [{ ready: true }])],
    () => "healthy",
  );

  await expect(notReadyPodLogs(runner, base, "registry")).resolves.toEqual(
    new Map(),
  );
  expect(run).not.toHaveBeenCalledWith(
    "kubectl",
    expect.arrayContaining(["logs"]),
    expect.anything(),
  );
});

test("a pod that has not started has no logs to read, so it is skipped", async () => {
  const { run, runner } = clusterWith(
    [podOf("registry-1", [{ ready: false }], "Pending")],
    () => "never read",
  );

  await expect(notReadyPodLogs(runner, base, "registry")).resolves.toEqual(
    new Map(),
  );
  expect(run).not.toHaveBeenCalledWith(
    "kubectl",
    expect.arrayContaining(["logs"]),
    expect.anything(),
  );
});

test("a restarted container's previous logs are read too, since its current run may be empty", async () => {
  const { run, runner } = clusterWith(
    [podOf("registry-1", [{ ready: false, restartCount: 1 }])],
    (args) => (args.includes("--previous") ? "previous crash" : ""),
  );

  await expect(notReadyPodLogs(runner, base, "registry")).resolves.toEqual(
    new Map([["registry-1", "previous crash"]]),
  );
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      ...base,
      "logs",
      "registry-1",
      "--container",
      "container-0",
      "--previous",
      "--tail",
      "20",
    ],
    { capture: true },
  );
});

test("a pod whose logs cannot be read is left out, and the other pods are still read", async () => {
  const { runner } = runnerFake((_command, args) => {
    if (args.includes("pods")) {
      return {
        stdout: JSON.stringify({
          items: [
            podOf("registry-1", [{ ready: false }]),
            podOf("registry-2", [{ ready: false }]),
          ],
        }),
        stderr: "",
        code: 0,
      };
    }
    if (args.includes("registry-1")) {
      throw new CommandError("kubectl", args, {
        stdout: "",
        stderr: "container not found",
        code: 1,
      });
    }
    return { stdout: "second pod's logs", stderr: "", code: 0 };
  });

  await expect(notReadyPodLogs(runner, base, "registry")).resolves.toEqual(
    new Map([["registry-2", "second pod's logs"]]),
  );
});

test("a pod labelled for another release is not read, and an unlabelled pod is", async () => {
  const { runner } = clusterWith(
    [
      podOf("other-1", [{ ready: false }], "Running", "elsewhere"),
      {
        ...podOf("unlabelled-1", [{ ready: false }]),
        metadata: { name: "unlabelled-1", labels: undefined },
      },
    ],
    () => "some logs",
  );

  await expect(notReadyPodLogs(runner, base, "registry")).resolves.toEqual(
    new Map([["unlabelled-1", "some logs"]]),
  );
});

test("any other failure to read a pod's logs is rethrown, never read as empty logs", async () => {
  const unreadable = new Error("kubectl exploded");
  const { runner } = runnerFake((_command, args) => {
    if (args.includes("pods")) {
      return {
        stdout: JSON.stringify({
          items: [podOf("registry-1", [{ ready: false }])],
        }),
        stderr: "",
        code: 0,
      };
    }
    throw unreadable;
  });

  await expect(notReadyPodLogs(runner, base, "registry")).rejects.toBe(
    unreadable,
  );
});

test("a namespace that does not exist yet reads as no pods, so there are no logs", async () => {
  const { runner } = runnerFake(() => {
    throw new CommandError("kubectl", [], {
      stdout: "",
      stderr: 'namespaces "registry-ns" not found',
      code: 1,
    });
  });

  await expect(notReadyPodLogs(runner, base, "registry")).resolves.toEqual(
    new Map(),
  );
});
