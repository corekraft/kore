import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import type { CommandContext, Mutate } from "./context.js";
import type { ParsedArgs } from "./flags.js";

export function parsedArgs(
  flags: Record<string, string | boolean> = {},
  positional: string[] = [],
): ParsedArgs {
  return { positional, flags: new Map(Object.entries(flags)) };
}

export function fakeRunner(): Runner {
  return { run: vi.fn() } as unknown as Runner;
}

export const sharedRunner: Runner = fakeRunner();

export function fakeRepository(
  environment: Record<string, unknown> = {},
  root = "/repo",
): Repository {
  return {
    root,
    catalog: { components: [] },
    versions: { tools: { yq: "4.54.2", helm: "4.3.1" } },
    environment: {
      name: "local",
      kubeContext: "k3d-kore-local",
      gateway: { name: "kore-gateway" },
      ...environment,
    },
  } as unknown as Repository;
}

export function fakeContext(
  overrides: Partial<CommandContext> = {},
): CommandContext {
  const runner = overrides.runner ?? sharedRunner;
  const mutate = vi.fn<Mutate>(async (_label, work) => work(runner));
  return {
    command: "local",
    action: "up",
    parsed: parsedArgs(),
    repository: fakeRepository(),
    environmentName: "local",
    runner,
    json: false,
    mutate,
    ...overrides,
  };
}
