import { expect, test } from "vitest";
import { kubernetesApiMarker } from "./kubernetes-api-marker.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

const repository = fakeRepository({ features: { "agent-substrate": true } });
const release = fakeComponent({ name: "kore-agent-substrate" });

const slice = (addresses: string[], ports: number[]) =>
  JSON.stringify({
    endpoints: addresses.map((address) => ({ addresses: [address] })),
    ports: ports.map((port) => ({ name: "https", port, protocol: "TCP" })),
  });

function markerFor(reply: string) {
  const { runner, run } = fakeRunner(() => reply);
  return { run, marker: kubernetesApiMarker(repository, runner, release) };
}

test.each(["kore-agent-runtime", "kore-agent-substrate"])(
  "reads nothing and gives no marker for %s while agent-substrate is off",
  async (name) => {
    const { runner, run } = fakeRunner();

    expect(
      await kubernetesApiMarker(
        fakeRepository({ features: { "agent-substrate": false } }),
        runner,
        fakeComponent({ name }),
      ),
    ).toBeUndefined();
    expect(run).not.toHaveBeenCalled();
  },
);

test("reads nothing and gives no marker for a release that looks up no address", async () => {
  const { runner, run } = fakeRunner();

  expect(
    await kubernetesApiMarker(repository, runner, fakeComponent()),
  ).toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("reads the EndpointSlice that the chart looks up", async () => {
  const { run, marker } = markerFor(slice(["192.0.2.10"], [6443]));

  await marker;

  expect(run.mock.calls[0]![1]).toEqual([
    "--context",
    "k3d-kore-local",
    "--namespace",
    "default",
    "get",
    "endpointslice/kubernetes",
    "--ignore-not-found",
    "--output",
    "json",
  ]);
});

test("gives a short hash that holds no address", async () => {
  expect(await markerFor(slice(["192.0.2.10"], [6443])).marker).toMatch(
    /^[0-9a-f]{16}$/,
  );
});

test.each([
  ["no EndpointSlice", ""],
  ["no address", slice([], [6443])],
  ["no port", slice(["192.0.2.10"], [])],
])("stops when the cluster gives %s", async (_what, reply) => {
  await expect(markerFor(reply).marker).rejects.toThrow(
    "The EndpointSlice default/kubernetes gives no address or no port of the Kubernetes API, and kore-agent-substrate needs both, so nothing was installed. Run `kubectl --context k3d-kore-local --namespace default get endpointslice kubernetes`, repair the cluster, then run kore platform up again.",
  );
});

test("names the command to run when it cannot read the EndpointSlice", async () => {
  const { runner } = fakeRunner(() => {
    throw new Error("Forbidden");
  });

  await expect(
    kubernetesApiMarker(repository, runner, release),
  ).rejects.toThrow(
    "Cannot read the EndpointSlice default/kubernetes, which gives the address of the Kubernetes API to kore-agent-substrate: Forbidden. Run `kubectl --context k3d-kore-local --namespace default get endpointslice kubernetes` to see the cause, then run kore platform up again.",
  );
});
