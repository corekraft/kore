import { expect, test } from "vitest";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";
import { kubernetesApiAddressVersion } from "./kubernetes-api-address-version.js";

const substrateOn = fakeRepository({ features: { "agent-substrate": true } });
const service = fakeComponent({ name: "kore-agent-runtime" });

function versionFor(reply: string) {
  const { runner, run } = fakeRunner(() => reply);
  return {
    run,
    version: kubernetesApiAddressVersion(substrateOn, runner, service),
  };
}

test("reads nothing for another component, or while agent substrate is off", async () => {
  const { runner, run } = fakeRunner();

  expect(
    await kubernetesApiAddressVersion(substrateOn, runner, fakeComponent()),
  ).toBeUndefined();
  expect(
    await kubernetesApiAddressVersion(fakeRepository(), runner, service),
  ).toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("reads the addresses and ports that the chart looks up", async () => {
  const { run, version } = versionFor("");

  expect(await version).toBeUndefined();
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

test("names the EndpointSlice and the command to check when it cannot read it", async () => {
  const { runner } = fakeRunner(() => {
    throw new Error("Forbidden");
  });

  await expect(
    kubernetesApiAddressVersion(substrateOn, runner, service),
  ).rejects.toThrow(
    "Cannot read EndpointSlice default/kubernetes, which says if the Kubernetes API of kore-agent-runtime has a new address: Forbidden. Run `kubectl --context k3d-kore-local --namespace default get endpointslice/kubernetes` to see the cause, then rerun.",
  );
});
