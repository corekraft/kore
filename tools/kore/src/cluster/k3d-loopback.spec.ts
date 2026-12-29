import { expect, test } from "vitest";
import type { Environment } from "../config/index.js";
import { CommandError } from "../runtime/index.js";
import { fakeRunner } from "./cluster-support.js";
import { refuseNonLoopbackPorts } from "./k3d-loopback.js";

type Fixture = Pick<Environment, "features" | "k3d">;

const serverLoadBalancer = "k3d-kore-local-serverlb";
const serverNode = "k3d-kore-local-server-0";
const substrateOn = { "agent-substrate": true };
const loopbackPorts = JSON.stringify({
  "6443/tcp": [{ HostIp: "127.0.0.1", HostPort: "6443" }],
  "30443/tcp": [{ HostIp: "127.0.0.1", HostPort: "443" }],
});

function docker(containers: Record<string, string | Error>) {
  return fakeRunner((_command, args) => {
    if (args[0] === "ps") {
      return Object.keys(containers).join("\n");
    }
    const name = args[args.length - 1] ?? "";
    const reply = containers[name];
    if (reply instanceof Error) {
      throw reply;
    }
    return reply ?? "null";
  });
}

function publishing(address: string): string {
  return JSON.stringify({
    "30443/tcp": [{ HostIp: address, HostPort: "443" }],
  });
}

function environmentOf(
  clusterName: string | undefined,
  features: Record<string, boolean> | undefined,
): Fixture {
  return {
    ...(features === undefined ? {} : { features }),
    ...(clusterName === undefined
      ? {}
      : { k3d: { clusterName, serviceCidr: "10.96.0.0/12", ports: [] } }),
  };
}

const kubeLocal = () => environmentOf("kore-local", substrateOn);

test("the bindings of the running containers of kore-local that are all loopback pass the check", async () => {
  const { runner, run } = docker({
    [serverLoadBalancer]: loopbackPorts,
    [serverNode]: loopbackPorts,
  });
  await expect(
    refuseNonLoopbackPorts(kubeLocal(), runner),
  ).resolves.toBeUndefined();
  expect(run).toHaveBeenNthCalledWith(
    1,
    "docker",
    [
      "ps",
      "--filter",
      "label=k3d.cluster=kore-local",
      "--format",
      "{{.Names}}",
    ],
    { capture: true },
  );
});

test("a binding on 0.0.0.0 is refused, naming its container, host port, container port and address, and the command that fixes it", async () => {
  const { runner } = docker({ [serverLoadBalancer]: publishing("0.0.0.0") });
  await expect(refuseNonLoopbackPorts(kubeLocal(), runner)).rejects.toThrow(
    "k3d cluster kore-local publishes ports on an address that is not loopback; each must be 127.0.0.0/8 or ::1: container k3d-kore-local-serverlb publishes host port 443 (container port 30443/tcp) on 0.0.0.0. Run `kore local down --prune` then `kore local up` to recreate the cluster from its overlay.",
  );
});

test("the API port of a node and a port the overlay does not declare are checked too, because the check reads the running containers", async () => {
  const { runner } = docker({
    [serverLoadBalancer]: JSON.stringify({
      "31999/tcp": [{ HostIp: "10.0.0.5", HostPort: "31999" }],
    }),
    [serverNode]: JSON.stringify({
      "6443/tcp": [{ HostIp: "::", HostPort: "6443" }],
    }),
  });
  await expect(refuseNonLoopbackPorts(kubeLocal(), runner)).rejects.toThrow(
    "container k3d-kore-local-server-0 publishes host port 6443 (container port 6443/tcp) on ::",
  );
  await expect(refuseNonLoopbackPorts(kubeLocal(), runner)).rejects.toThrow(
    "publishes host port 31999 (container port 31999/tcp) on 10.0.0.5",
  );
});

test.each(["127.0.0.1", "127.255.255.254", "::1"])(
  "the loopback address %s is accepted",
  async (address) => {
    const { runner } = docker({
      [serverLoadBalancer]: publishing(address),
    });
    await expect(
      refuseNonLoopbackPorts(kubeLocal(), runner),
    ).resolves.toBeUndefined();
  },
);

test.each(["0.0.0.0", "::", "10.0.0.5", "128.0.0.1", "127.0.0.256"])(
  "the address %s, which is not loopback, is refused",
  async (address) => {
    const { runner } = docker({
      [serverLoadBalancer]: publishing(address),
    });
    await expect(refuseNonLoopbackPorts(kubeLocal(), runner)).rejects.toThrow(
      `on ${address}`,
    );
  },
);

test("a binding with an empty address, or with no address field, is refused as having an empty address", async () => {
  for (const binding of [
    { HostIp: "", HostPort: "443" },
    { HostPort: "443" },
  ]) {
    const { runner } = docker({
      [serverLoadBalancer]: JSON.stringify({
        "30443/tcp": [binding],
      }),
    });
    await expect(refuseNonLoopbackPorts(kubeLocal(), runner)).rejects.toThrow(
      "publishes host port 443 (container port 30443/tcp) on an empty address",
    );
  }
});

test("a failed container listing refuses, and is never read as no running containers", async () => {
  const { runner } = fakeRunner(() => {
    throw new CommandError("docker", ["ps"], {
      stdout: "",
      stderr: "Cannot connect to the Docker daemon",
      code: 1,
    });
  });
  await expect(refuseNonLoopbackPorts(kubeLocal(), runner)).rejects.toThrow(
    "the running containers of kore-local cannot be listed to check their port bindings; check that Docker is running. Cause: docker ps failed (1): Cannot connect to the Docker daemon",
  );
});

test("a container whose bindings cannot be read refuses and is named, never read as no ports", async () => {
  const unreadable = new CommandError("docker", ["inspect"], {
    stdout: "",
    stderr: "permission denied",
    code: 1,
  });
  const { runner } = docker({
    [serverLoadBalancer]: loopbackPorts,
    [serverNode]: unreadable,
  });
  await expect(refuseNonLoopbackPorts(kubeLocal(), runner)).rejects.toThrow(
    "docker inspect k3d-kore-local-server-0 failed, so its port bindings cannot be read, and an unread binding counts as not loopback; check that Docker is running and that the container exists.",
  );
  const { runner: notJson } = docker({ [serverLoadBalancer]: "not json" });
  await expect(refuseNonLoopbackPorts(kubeLocal(), notJson)).rejects.toThrow(
    "docker inspect k3d-kore-local-serverlb printed output that is not JSON, so its port bindings cannot be read: not json; run `docker inspect k3d-kore-local-serverlb` to see its bindings",
  );
});

test("a cluster with no running container, or one whose containers publish no port, passes the check", async () => {
  const { runner: none } = docker({});
  await expect(
    refuseNonLoopbackPorts(kubeLocal(), none),
  ).resolves.toBeUndefined();
  const { runner: unpublished } = docker({
    [serverLoadBalancer]: "null",
    [serverNode]: JSON.stringify({ "6443/tcp": null }),
  });
  await expect(
    refuseNonLoopbackPorts(kubeLocal(), unpublished),
  ).resolves.toBeUndefined();
});

test.each([
  ["kore-nonprod", environmentOf("kore-nonprod", substrateOn)],
  ["kore-prod", environmentOf("kore-prod", substrateOn)],
  [
    "a local cluster of another name",
    environmentOf("kore-scratch", substrateOn),
  ],
  [
    "kore-local with the agent-substrate flag off",
    environmentOf("kore-local", { "agent-substrate": false }),
  ],
  ["an environment with no k3d cluster", environmentOf(undefined, substrateOn)],
])(
  "%s reads no container and refuses nothing, even with a binding on 0.0.0.0",
  async (_, environment) => {
    const { runner, run } = docker({
      [serverLoadBalancer]: publishing("0.0.0.0"),
    });
    await expect(
      refuseNonLoopbackPorts(environment, runner),
    ).resolves.toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  },
);
