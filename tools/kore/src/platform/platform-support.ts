import { vi } from "vitest";
import type { Component, Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";

export type Run = Runner["run"];

export function fakeComponent(overrides: Partial<Component> = {}): Component {
  return {
    name: "reference",
    phase: "core",
    namespace: "reference",
    kind: "helm",
    repository: "oci://registry.example/charts",
    chart: "reference",
    version: "1.2.3",
    ownsCRDs: [],
    dependencies: [],
    timeout: "10m",
    readiness: [],
    ...overrides,
  };
}

export function fakeRunner(
  reply: (command: string, args: readonly string[]) => string = () => "",
) {
  const run = vi.fn<Run>(async (command, args) => ({
    stdout: reply(command, args),
    stderr: "",
    code: 0,
  }));
  const runner: Runner = { run };
  return { runner, run };
}

export function fakeRepository(
  environment: Record<string, unknown> = {},
  root = "/repo",
): Repository {
  return {
    root,
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext: "k3d-kore-local",
      ...environment,
    },
  } as unknown as Repository;
}
