import { beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import { afterExists } from "./readiness-existence.js";
import { namespacedCheck } from "./readiness-namespaced.js";

vi.mock("./probe.js");
vi.mock("./readiness-existence.js");

type Run = Runner["run"];

const ENTRY = "workers:deployment/pool";
const IN_WORKERS = ["--context", "k3d-kore-local", "--namespace", "workers"];

function checkFor(entry: string, failure?: Error) {
  const run = vi.fn<Run>(async () => {
    if (failure) {
      throw failure;
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  const context = {
    repository: { environment: { kubeContext: "k3d-kore-local" } },
    runner: { run },
  };
  return { run, check: namespacedCheck(context, entry) };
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

test("waits for the rollout of the Deployment in the namespace that the entry names", async () => {
  const { check, run } = checkFor(ENTRY);

  await check!.run("5m");

  expect(run.mock.calls).toEqual([
    [
      "kubectl",
      [...IN_WORKERS, "rollout", "status", "deployment/pool", "--timeout=5m"],
      { capture: false },
    ],
  ]);
});

test("first waits until the Deployment exists, because a controller makes it", () => {
  const { check } = checkFor(ENTRY);

  expect(check!.condition).toBe(
    "exists and rollout complete in namespace workers",
  );
  expect(afterExists).toHaveBeenCalledWith(
    expect.objectContaining({ base: IN_WORKERS }),
    "deployment/pool",
    expect.anything(),
  );
});

test("a failure keeps the kubectl message and gives the command that shows the cause", async () => {
  const { check } = checkFor(ENTRY, new Error("timed out waiting"));

  await expect(check!.run("5m")).rejects.toThrow(
    "timed out waiting. Run `kubectl --context k3d-kore-local --namespace workers describe deployment/pool` to see the cause.",
  );
});
