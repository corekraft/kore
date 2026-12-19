import { beforeEach, expect, test, vi } from "vitest";
import type { Component, Repository } from "../config/index.js";
import { readinessGatedOff } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  assertOwnedCrdsExist,
  errorMessage,
  helmReleaseStatus,
  releaseStatusOf,
} from "./probe.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  readinessGatedOff: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(readinessGatedOff).mockReturnValue(false);
});

type Run = Runner["run"];

const repository = {
  environment: { kubeContext: "k3d-kore-local" },
} as unknown as Repository;

function component(extra: Record<string, unknown> = {}): Component {
  return {
    name: "gateway",
    namespace: "kore-system",
    ...extra,
  } as unknown as Component;
}

function fakeRunner(stdout = "") {
  const run = vi.fn<Run>(async () => ({ stdout, stderr: "", code: 0 }));
  return { runner: { run } as Runner, run };
}

test("an Error reports its message", () => {
  expect(errorMessage(new Error("the server is unreachable"))).toBe(
    "the server is unreachable",
  );
});

test("a value that is not an Error is reported as its string form", () => {
  expect(errorMessage("forbidden")).toBe("forbidden");
  expect(errorMessage(42)).toBe("42");
});

test("a Helm release reports its status string", () => {
  expect(
    releaseStatusOf(JSON.stringify({ info: { status: "deployed" } })),
  ).toBe("deployed");
});

test("a Helm release whose status is an object reports the status inside it", () => {
  expect(
    releaseStatusOf(JSON.stringify({ info: { status: { status: "failed" } } })),
  ).toBe("failed");
});

test("a Helm release with no info reports no status, so the caller decides", () => {
  expect(releaseStatusOf("{}")).toBeUndefined();
});

test("a Helm status that is not JSON throws rather than reporting a status", () => {
  expect(() => releaseStatusOf("not json")).toThrow(SyntaxError);
});

test("the Helm release status is read with the release name, namespace and context, as JSON", async () => {
  const { runner, run } = fakeRunner(
    JSON.stringify({ info: { status: "deployed" } }),
  );

  await expect(
    helmReleaseStatus(repository, runner, component()),
  ).resolves.toBe("deployed");

  expect(run).toHaveBeenCalledWith(
    "helm",
    [
      "status",
      "gateway",
      "--namespace",
      "kore-system",
      "--kube-context",
      "k3d-kore-local",
      "--output",
      "json",
    ],
    { capture: true },
  );
});

test("a component with no owned CRDs runs no kubectl call at all", async () => {
  const { runner, run } = fakeRunner();

  await assertOwnedCrdsExist(repository, runner, component({ ownsCRDs: [] }));

  expect(run).not.toHaveBeenCalled();
});

test("each owned CRD is looked up by name in the environment's context, in order", async () => {
  const { runner, run } = fakeRunner();

  await assertOwnedCrdsExist(
    repository,
    runner,
    component({ ownsCRDs: ["gateways.example.io", "routes.example.io"] }),
  );

  expect(run.mock.calls).toEqual([
    [
      "kubectl",
      [
        "--context",
        "k3d-kore-local",
        "get",
        "crd/gateways.example.io",
        "-o",
        "name",
      ],
      { capture: true },
    ],
    [
      "kubectl",
      [
        "--context",
        "k3d-kore-local",
        "get",
        "crd/routes.example.io",
        "-o",
        "name",
      ],
      { capture: true },
    ],
  ]);
});

test("a missing owned CRD fails the check and does not look up the CRDs after it", async () => {
  const run = vi.fn<Run>(async () => {
    throw new Error(
      'customresourcedefinitions "gateways.example.io" not found',
    );
  });

  await expect(
    assertOwnedCrdsExist(
      repository,
      { run } as unknown as Runner,
      component({ ownsCRDs: ["gateways.example.io", "routes.example.io"] }),
    ),
  ).rejects.toThrow('"gateways.example.io" not found');

  expect(run).toHaveBeenCalledTimes(1);
});

const backupCrd = "backuprequests.backup.kore.dev";
const backupGate = `crd/${backupCrd}`;

function backupComponent(): Component {
  return component({
    ownsCRDs: [backupCrd],
    readinessFlags: { [backupGate]: "database-backups" },
  });
}

test("a CRD whose flag is off is not waited on, so the wait runs no kubectl call and does not fail", async () => {
  vi.mocked(readinessGatedOff).mockReturnValue(true);
  const { runner, run } = fakeRunner();
  const owned = backupComponent();

  await expect(
    assertOwnedCrdsExist(repository, runner, owned),
  ).resolves.toBeUndefined();

  expect(readinessGatedOff).toHaveBeenCalledWith(
    repository.environment,
    owned,
    backupGate,
  );
  expect(run).not.toHaveBeenCalled();
});

test("a CRD whose flag is on is still looked up by name, so the wait runs", async () => {
  vi.mocked(readinessGatedOff).mockReturnValue(false);
  const { runner, run } = fakeRunner();
  const owned = backupComponent();

  await assertOwnedCrdsExist(repository, runner, owned);

  expect(readinessGatedOff).toHaveBeenCalledWith(
    repository.environment,
    owned,
    backupGate,
  );
  expect(run).toHaveBeenCalledWith(
    "kubectl",
    ["--context", "k3d-kore-local", "get", `crd/${backupCrd}`, "-o", "name"],
    { capture: true },
  );
});
