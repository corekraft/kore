import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { patchFailure } from "./helm-patch.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

const repository = {
  ...fakeRepository(),
  versions: { components: {} },
} as ReturnType<typeof fakeRepository>;

const patch = {
  target: { kind: "Deployment", name: "app", container: "app" },
  reason: "fix-probe",
  probes: { livenessProbe: { initialDelaySeconds: 10 } },
};

test("patchFailure runs no helm for a component with no patches", async () => {
  const run = vi.fn();
  const runner = { run } as unknown as Runner;
  expect(
    await patchFailure(repository, runner, fakeComponent()),
  ).toBeUndefined();
  expect(run).not.toHaveBeenCalled();
});

test("patchFailure returns the message of a patch whose target is missing", async () => {
  const runner = {
    run: vi
      .fn()
      .mockRejectedValue(new Error("patch target app does not exist")),
  } as unknown as Runner;
  expect(
    await patchFailure(repository, runner, fakeComponent({ patches: [patch] })),
  ).toBe("patch target app does not exist");
});
