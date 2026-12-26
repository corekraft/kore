import { expect, test } from "vitest";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";
import { kubernetesApiAddressVersion } from "./kubernetes-api-address-version.js";

const substrateOn = fakeRepository({ features: { "agent-substrate": true } });
const service = fakeComponent({ name: "kore-agent-runtime" });
const releases = ["kore-agent-runtime", "kore-agent-substrate"];

function versionFor(reply: string, release = service) {
  const { runner, run } = fakeRunner(() => reply);
  return {
    run,
    version: kubernetesApiAddressVersion(substrateOn, runner, release),
  };
}

test("reads nothing for another component, or while agent substrate is off", async () => {
  const { runner, run } = fakeRunner();

  expect(
    await kubernetesApiAddressVersion(substrateOn, runner, fakeComponent()),
  ).toBeUndefined();
  for (const name of releases) {
    expect(
      await kubernetesApiAddressVersion(
        fakeRepository(),
        runner,
        fakeComponent({ name }),
      ),
    ).toBeUndefined();
  }
  expect(run).not.toHaveBeenCalled();
});

test("reads the addresses and ports that the chart looks up", async () => {
  const { run, version } = versionFor("10.0.0.1 TCP/6443 ");

  await version;
  expect(run.mock.calls[0]![1]).toEqual([
    "--context",
    "k3d-kore-local",
    "--namespace",
    "default",
    "get",
    "endpointslice/kubernetes",
    "--ignore-not-found",
    "--output",
    "jsonpath={range .endpoints[*]}{.addresses[*]} {end}{range .ports[*]}{.protocol}/{.port} {end}",
  ]);
});

test("gives a version that changes with an address or a port, and not with their order", async () => {
  const first = await versionFor("10.0.0.1 10.0.0.2 TCP/6443 ").version;

  expect(first).toMatch(/^[0-9a-f]{16}$/);
  expect(await versionFor("10.0.0.2 10.0.0.1 TCP/6443 ").version).toBe(first);
  expect(await versionFor("10.0.0.1 10.0.0.3 TCP/6443 ").version).not.toBe(
    first,
  );
  expect(await versionFor("10.0.0.1 10.0.0.2 TCP/6444 ").version).not.toBe(
    first,
  );
});

test.each([
  ["no EndpointSlice", ""],
  ["no address", "TCP/6443 "],
  ["no port", "10.0.0.1 "],
])(
  "stops when the cluster gives %s, so the release is not installed",
  async (_what, reply) => {
    const release = fakeComponent({ name: "kore-agent-substrate" });

    await expect(versionFor(reply, release).version).rejects.toThrow(
      "EndpointSlice default/kubernetes gives no address or no port of the Kubernetes API, and kore-agent-substrate needs both, so kore-agent-substrate was not installed. Run `kubectl --context k3d-kore-local --namespace default get endpointslice/kubernetes`, repair the cluster, then run kore platform up --environment local again.",
    );
  },
);

test.each(releases)(
  "names the EndpointSlice and the command to check when it cannot read it for %s",
  async (name) => {
    const { runner } = fakeRunner(() => {
      throw new Error("Forbidden");
    });

    await expect(
      kubernetesApiAddressVersion(substrateOn, runner, fakeComponent({ name })),
    ).rejects.toThrow(
      `Cannot read EndpointSlice default/kubernetes, which says if the Kubernetes API of ${name} has a new address: Forbidden. Run \`kubectl --context k3d-kore-local --namespace default get endpointslice/kubernetes\` to see the cause, then rerun.`,
    );
  },
);
