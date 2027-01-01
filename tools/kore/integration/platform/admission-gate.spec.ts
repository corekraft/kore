import { expect, test } from "vitest";
import { featureEnabled, loadRepository } from "../../src/config/index.js";
import {
  activationLabel,
  assertAdmissionGateOpen,
  closedAdmissionGate,
  ensureClosedAdmissionGate,
  platformGeneration,
  readAdmissionGate,
} from "../../src/testing/index.js";
import { type Call, gateRunner, liveGate } from "./admission-gate-support.js";

test("the platform generation is stable for one desired state and differs per environment", async () => {
  const local = await loadRepository("local");
  const managed = await loadRepository("managed-example");
  expect(platformGeneration(local)).toBe(platformGeneration(local));
  expect(platformGeneration(local)).not.toBe(platformGeneration(managed));
  expect(platformGeneration(local)).toMatch(/^g-[0-9a-f]{12}$/);
});

test("the platform generation changes when the catalog changes", async () => {
  const local = await loadRepository("local");
  const changed = {
    ...local,
    catalog: {
      ...local.catalog,
      components: local.catalog.components.slice(1),
    },
  };
  expect(platformGeneration(changed)).not.toBe(platformGeneration(local));
});

test("the gate is born closed for the current generation and exempts every platform namespace", async () => {
  const repository = await loadRepository("local");
  const gate = closedAdmissionGate(repository);
  expect(gate).toMatchObject({
    kind: "KoreApplicationAdmission",
    metadata: { name: "kore-application-admission" },
    spec: {
      parameters: {
        state: "closed",
        generation: platformGeneration(repository),
      },
    },
  });
  const parameters = gate.spec.parameters;
  for (const component of repository.catalog.components) {
    const active =
      component.applicationNamespace === true &&
      (component.featureFlag === undefined ||
        featureEnabled(repository.environment, component.featureFlag));
    if (active) {
      expect(parameters.platformNamespaces).not.toContain(component.namespace);
      continue;
    }
    expect(parameters.platformNamespaces).toContain(component.namespace);
  }
  expect(
    repository.catalog.components
      .filter(({ applicationNamespace }) => applicationNamespace === true)
      .map(({ namespace }) => namespace),
  ).toEqual(["grants"]);
  expect(parameters.platformNamespaces).toContain("grants");
  expect(parameters.platformNamespaces).not.toContain("reference");
  expect(parameters.platformNamespaces).not.toContain("default");
  expect(parameters.bootstrapGroups).toContain("kore:bootstrap");
});

test("the gate matches every PodSpec-bearing kind and the claim, and lets only cluster controllers keep admitted workloads running", async () => {
  const gate = closedAdmissionGate(await loadRepository("local"));
  const kinds = gate.spec.match.kinds.flatMap((match) => match.kinds);
  for (const kind of [
    "Pod",
    "ReplicaSet",
    "ReplicationController",
    "Deployment",
    "StatefulSet",
    "DaemonSet",
    "Job",
    "CronJob",
    "PostgreSQLInstance",
    "Namespace",
  ]) {
    expect(kinds).toContain(kind);
  }
  const { controllerIdentities, bootstrapGroups } = gate.spec.parameters;
  expect(controllerIdentities).toContain(
    "system:serviceaccount:kube-system:replicaset-controller",
  );
  for (const identity of controllerIdentities) {
    expect(identity).toMatch(/^system:(serviceaccount:kube-system:|kube-)/);
    expect(bootstrapGroups).not.toContain(identity);
  }
});

test("ensuring the gate applies it closed to the configured context under the bootstrap field manager", async () => {
  const repository = await loadRepository("local");
  const calls: Call[] = [];

  await ensureClosedAdmissionGate(repository, gateRunner(calls));

  const applies = calls.filter(({ args }) => args.includes("apply"));
  expect(applies).toHaveLength(1);
  const [call] = applies;
  expect(call?.command).toBe("kubectl");
  expect(call?.args).toEqual([
    "--context",
    repository.environment.kubeContext,
    "apply",
    "--server-side",
    "--field-manager=kore-bootstrap-gate",
    "--force-conflicts",
    "--filename=-",
  ]);
  expect(JSON.parse(call?.input ?? "{}")).toMatchObject({
    spec: { parameters: { state: "closed" } },
  });
});

test("reading an absent gate reports none", async () => {
  const repository = await loadRepository("local");
  expect(await readAdmissionGate(repository, gateRunner([]))).toBeUndefined();
});

test("reading a gate from a cluster without the gate API reports none", async () => {
  const repository = await loadRepository("local");
  const runner = gateRunner(
    [],
    undefined,
    `error: the server doesn't have a resource type "koreapplicationadmission"`,
  );
  expect(await readAdmissionGate(repository, runner)).toBeUndefined();
});

test("reading the gate rethrows unexpected failures", async () => {
  const repository = await loadRepository("local");
  const runner = gateRunner([], undefined, "Unable to connect to the server");
  await expect(readAdmissionGate(repository, runner)).rejects.toThrow(
    /Unable to connect/,
  );
});

test("app admission is refused with the remedy when the gate does not exist", async () => {
  const repository = await loadRepository("local");
  await expect(
    assertAdmissionGateOpen(repository, gateRunner([])),
  ).rejects.toThrow(/gate.*(absent|does not exist).*kore platform up/is);
});

test("app admission is refused while the gate is closed and names its generation", async () => {
  const repository = await loadRepository("local");
  const generation = platformGeneration(repository);
  const runner = gateRunner([], liveGate("closed", generation));
  await expect(assertAdmissionGateOpen(repository, runner)).rejects.toThrow(
    new RegExp(`closed.*${generation}`, "is"),
  );
});

test("app admission is refused when the gate belongs to another generation", async () => {
  const repository = await loadRepository("local");
  const runner = gateRunner([], liveGate("open", "g-000000000000"));
  await expect(assertAdmissionGateOpen(repository, runner)).rejects.toThrow(
    /stale.*g-000000000000.*kore platform up/is,
  );
});

test("app admission proceeds with the current generation when the gate is open", async () => {
  const repository = await loadRepository("local");
  const generation = platformGeneration(repository);
  const runner = gateRunner([], liveGate("open", generation));
  expect(await assertAdmissionGateOpen(repository, runner)).toBe(generation);
});

test("an unrecognised gate state is treated as closed", async () => {
  const repository = await loadRepository("local");
  const generation = platformGeneration(repository);
  const runner = gateRunner([], liveGate("ajar", generation));
  await expect(assertAdmissionGateOpen(repository, runner)).rejects.toThrow(
    /closed/i,
  );
});

test("the activation label is the platform-owned generation label", () => {
  expect(activationLabel).toBe("platform.kore.dev/activation-generation");
});

test("reading the gate never mutates the cluster", async () => {
  const repository = await loadRepository("local");
  const calls: Call[] = [];
  await readAdmissionGate(repository, gateRunner(calls));
  expect(calls[0]?.args).toContain("get");
  expect(calls[0]?.args).toContain("--context");
  expect(calls.flatMap((call) => call.args)).not.toContain("apply");
});
