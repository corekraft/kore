import { beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import { afterExists } from "./readiness-existence.js";
import { namespacedCheck } from "./readiness-namespaced.js";

vi.mock("./probe.js");
vi.mock("./readiness-existence.js");

const ENTRY = "workers:deployment/pool";
const IN_WORKERS = ["--context", "k3d-kore-local", "--namespace", "workers"];

function checkFor(entry: string, failure?: Error) {
  const run = vi.fn(async () => {
    if (failure) {
      throw failure;
    }
  });
  const checkWithBase = vi.fn(() => ({ condition: "the plain rule", run }));
  const context = {
    repository: { environment: { kubeContext: "k3d-kore-local" } },
    runner: {} as Runner,
    checkWithBase,
  };
  return { run, checkWithBase, check: namespacedCheck(context, entry) };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(errorMessage).mockImplementation((error) =>
    String((error as Error).message),
  );
  vi.mocked(afterExists).mockImplementation((_context, _resource, check) => ({
    condition: `exists and ${check.condition}`,
    run: check.run,
  }));
});

test("leaves an entry that names no namespace to the other checks", () => {
  expect(checkFor("deployment/pool").check).toBeUndefined();
});

test("checks the Deployment with the rule of a plain entry, in the namespace that the entry names", async () => {
  const { check, run, checkWithBase } = checkFor(ENTRY);

  await check!.run("5m");

  expect(checkWithBase).toHaveBeenCalledWith(IN_WORKERS, "deployment/pool");
  expect(run).toHaveBeenCalledWith("5m");
});

test("first waits until the Deployment exists, because a controller makes it", () => {
  const { check } = checkFor(ENTRY);

  expect(check!.condition).toBe(
    "exists and the plain rule in namespace workers",
  );
  expect(afterExists).toHaveBeenCalledWith(
    expect.objectContaining({ base: IN_WORKERS }),
    "deployment/pool",
    expect.anything(),
  );
});

test("a failure keeps its message and gives the command that shows the cause", async () => {
  const { check } = checkFor(ENTRY, new Error("timed out waiting"));

  await expect(check!.run("5m")).rejects.toThrow(
    "timed out waiting. Run `kubectl --context k3d-kore-local --namespace workers describe deployment/pool` to see the cause.",
  );
});

const noReplica = () =>
  new Error("deployment/pool has no available replicas (scaled to zero)");
const POOL_ENTRY = "agent-sandbox-workers:deployment/agent-runtime";
const IN_POOL = "--context k3d-kore-local --namespace agent-sandbox-workers";

test("another Deployment with no available replica gets the command that shows the cause, and nothing about a worker pool", async () => {
  const { check } = checkFor(ENTRY, noReplica());

  const failure = await check!.run("5m").catch((error: Error) => error.message);

  expect(failure).toBe(
    "deployment/pool has no available replicas (scaled to zero). Run `kubectl --context k3d-kore-local --namespace workers describe deployment/pool` to see the cause.",
  );
});

test("the Deployment of the worker pool with no available replica names the brake, the WorkerPool and the value in git", async () => {
  const { check } = checkFor(POOL_ENTRY, noReplica());

  await expect(check!.run("5m")).rejects.toThrow(
    `Run \`kubectl ${IN_POOL} describe deployment/agent-runtime\` to see the cause. The brake, a stop of all sandboxes by hand, may hold the WorkerPool agent-runtime at 0 replicas: run \`kubectl ${IN_POOL} get workerpools.ate.dev agent-runtime\`, and ask who stopped the sandboxes before you set its spec.replicas back to 1, the value in infra/charts/platform-substrate/templates/agent-runtime-sandboxes.yaml.`,
  );
});

test("a Deployment that no controller made is named as such, with the command that shows why", async () => {
  const { check } = checkFor(
    ENTRY,
    new Error(
      'Error from server (NotFound): deployments.apps "pool" not found',
    ),
  );

  await expect(check!.run("5m")).rejects.toThrow(
    '"pool" not found. No controller made deployment/pool in namespace workers. Run `kubectl --context k3d-kore-local --namespace workers get events` and read the log of the controller that makes it.',
  );
});
