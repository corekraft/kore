import { expect, test } from "vitest";
import { CommandError, CommandTimeoutError } from "../runtime/index.js";
import { releasePodLogs } from "./fail-fast-logs.js";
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

  await expect(releasePodLogs(runner, base, "registry")).resolves.toEqual([
    { pod: "registry-1", ready: false, text: "CREATE DATABASE denied" },
  ]);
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

test("a pod whose containers are all ready is reported ready, and its logs are not read", async () => {
  const { run, runner } = clusterWith(
    [podOf("registry-1", [{ ready: true }])],
    () => "healthy",
  );

  await expect(releasePodLogs(runner, base, "registry")).resolves.toEqual([
    { pod: "registry-1", ready: true, text: "" },
  ]);
  expect(run).not.toHaveBeenCalledWith(
    "kubectl",
    expect.arrayContaining(["logs"]),
    expect.anything(),
  );
});

test("a pod that has not started is not ready, and has no logs to read", async () => {
  const { run, runner } = clusterWith(
    [podOf("registry-1", [{ ready: false }], "Pending")],
    () => "never read",
  );

  await expect(releasePodLogs(runner, base, "registry")).resolves.toEqual([
    { pod: "registry-1", ready: false, text: "" },
  ]);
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

  await expect(releasePodLogs(runner, base, "registry")).resolves.toEqual([
    { pod: "registry-1", ready: false, text: "previous crash" },
  ]);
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

test("a pod whose container is not found keeps no text, and the other pods are still read", async () => {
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

  await expect(releasePodLogs(runner, base, "registry")).resolves.toEqual([
    { pod: "registry-1", ready: false, text: "" },
    { pod: "registry-2", ready: false, text: "second pod's logs" },
  ]);
});

test("a pod labelled for another release is not reported, and an unlabelled pod is", async () => {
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

  await expect(releasePodLogs(runner, base, "registry")).resolves.toEqual([
    { pod: "unlabelled-1", ready: false, text: "some logs" },
  ]);
});

test("a refusal to read a pod's logs, such as forbidden access, is rethrown and never read as empty logs", async () => {
  const refused = new CommandError("kubectl", [], {
    stdout: "",
    stderr:
      'pods "registry-1" is forbidden: User "jun" cannot get resource "pods/log"',
    code: 1,
  });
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
    throw refused;
  });

  await expect(releasePodLogs(runner, base, "registry")).rejects.toBe(refused);
});

test("an RBAC refusal whose message ends in not found, such as a missing clusterrole, is rethrown and never read as empty logs", async () => {
  const refused = new CommandError("kubectl", [], {
    stdout: "",
    stderr: 'clusterrole.rbac.authorization.k8s.io "registry-reader" not found',
    code: 1,
  });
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
    throw refused;
  });

  await expect(releasePodLogs(runner, base, "registry")).rejects.toBe(refused);
});

test("a pod that failed has its logs read, even when no container restarted", async () => {
  const { runner } = clusterWith(
    [podOf("job-1", [{ ready: false }], "Failed")],
    () => "job output",
  );

  await expect(releasePodLogs(runner, base, "registry")).resolves.toEqual([
    { pod: "job-1", ready: false, text: "job output" },
  ]);
});

test("a namespace that does not exist yet reads as no pods, so there are no logs", async () => {
  const { runner } = runnerFake(() => {
    throw new CommandError("kubectl", [], {
      stdout: "",
      stderr: 'namespaces "registry-ns" not found',
      code: 1,
    });
  });

  await expect(releasePodLogs(runner, base, "registry")).resolves.toEqual([]);
});

test("a failed discovery of the pod resource, such as no matches for kind, is rethrown and never read as no pods", async () => {
  const discovery = new CommandError("kubectl", [], {
    stdout: "",
    stderr: 'no matches for kind "Pod" in version "v1"',
    code: 1,
  });
  const { runner } = runnerFake(() => {
    throw discovery;
  });

  await expect(releasePodLogs(runner, base, "registry")).rejects.toBe(
    discovery,
  );
});

test("a log read that times out is rethrown, even when its partial output says not found", async () => {
  const timedOut = new CommandTimeoutError(
    "kubectl",
    [],
    { stdout: "", stderr: "container not found", code: 1 },
    10_000,
    false,
  );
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
    throw timedOut;
  });

  await expect(releasePodLogs(runner, base, "registry")).rejects.toBe(timedOut);
});

test("a refusal to list pods, such as forbidden access, is rethrown and never read as no pods", async () => {
  const refused = new CommandError("kubectl", [], {
    stdout: "",
    stderr: 'pods is forbidden: User "jun" cannot list resource "pods"',
    code: 1,
  });
  const { runner } = runnerFake(() => {
    throw refused;
  });

  await expect(releasePodLogs(runner, base, "registry")).rejects.toBe(refused);
});

test("a pod whose init container keeps failing has that container's previous logs read, though it never reached Running", async () => {
  const pending = {
    metadata: {
      name: "backstage-1",
      labels: { "app.kubernetes.io/instance": "registry" },
    },
    status: {
      phase: "Pending",
      initContainerStatuses: [
        { name: "wait-for-keycloak", ready: false, restartCount: 1 },
      ],
      containerStatuses: [],
    },
  };
  const { run, runner } = clusterWith([pending], (args) =>
    args.includes("--previous") ? "keycloak unreachable" : "",
  );

  await expect(releasePodLogs(runner, base, "registry")).resolves.toEqual([
    { pod: "backstage-1", ready: false, text: "keycloak unreachable" },
  ]);
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    [
      ...base,
      "logs",
      "backstage-1",
      "--container",
      "wait-for-keycloak",
      "--previous",
      "--tail",
      "20",
    ],
    { capture: true },
  );
});
