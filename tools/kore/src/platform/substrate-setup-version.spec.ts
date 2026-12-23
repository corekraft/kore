import { expect, test } from "vitest";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";
import { substrateSetupVersion } from "./substrate-setup-version.js";

const repository = fakeRepository();
const service = fakeComponent({ name: "kore-agent-runtime" });

function versionFor(reply: string) {
  const { runner, run } = fakeRunner(() => reply);
  return { run, version: substrateSetupVersion(repository, runner, service) };
}

test("reads nothing and gives no version for another component", async () => {
  const { runner, run } = fakeRunner();

  expect(
    await substrateSetupVersion(repository, runner, fakeComponent()),
  ).toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("reads the two keys that the service looks up, and accepts that the ConfigMap is absent", async () => {
  const { run, version } = versionFor("");

  expect(await version).toBeUndefined();
  expect(run.mock.calls[0]![1]).toEqual([
    "--context",
    "k3d-kore-local",
    "--namespace",
    "agent-runtime-substrate-setup",
    "get",
    "configmap/substrate-setup",
    "--ignore-not-found",
    "--output",
    "jsonpath={.data.atespace} {.data.actor-template-name}",
  ]);
});

test("gives no version while the ConfigMap holds neither key", async () => {
  expect(await versionFor(" ").version).toBeUndefined();
});

test("gives a version that changes with the actor template, and only then", async () => {
  const first = await versionFor("agent-runtime sandbox-111").version;

  expect(first).toMatch(/^[0-9a-f]{16}$/);
  expect(await versionFor("agent-runtime sandbox-111").version).toBe(first);
  expect(await versionFor("agent-runtime sandbox-222").version).not.toBe(first);
});

test("names the ConfigMap and the command to check when it cannot read it", async () => {
  const { runner } = fakeRunner(() => {
    throw new Error("Forbidden");
  });

  await expect(
    substrateSetupVersion(repository, runner, service),
  ).rejects.toThrow(
    "Cannot read ConfigMap agent-runtime-substrate-setup/substrate-setup, which says if the actor template of kore-agent-runtime changed: Forbidden. Run `kubectl --context k3d-kore-local --namespace agent-runtime-substrate-setup get configmap substrate-setup` to see the cause, then rerun.",
  );
});
