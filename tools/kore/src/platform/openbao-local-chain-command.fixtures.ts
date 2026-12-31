import { vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { ChainDeps, StepResult } from "./openbao-local-chain-actions.js";
import type { CommandDeps } from "./openbao-local-chain-command.js";
import type { ChainRecord } from "./openbao-local-chain-run.js";
import type {
  NamespaceEntry,
  NamespaceRecord,
} from "./openbao-local-chain-namespaces.js";
import type {
  KeptRecord,
  KeptWritten,
} from "./openbao-local-chain-way-back.js";

export const localRepository = {
  environment: {
    name: "local",
    features: { openbao: true, "openbao-operator-login": true },
  },
} as unknown as Repository;

export function memoryRecord(kept?: KeptWritten): ChainRecord &
  NamespaceRecord &
  KeptRecord & {
    keys: Set<string>;
    paths: Set<string>;
  } {
  const keys = new Set<string>();
  const paths = new Set<string>();
  const namespaces: Record<string, NamespaceEntry> = {};
  let listed: KeptWritten | undefined = kept;
  return {
    keys,
    paths,
    hasPassed: (key) => keys.has(key),
    markPassed: async (key) => {
      keys.add(key);
    },
    hasWritten: (path) =>
      paths.has(path) || listed?.paths.includes(path) === true,
    markWritten: async (path) => {
      paths.add(path);
    },
    namespaceEntry: (name) => namespaces[name],
    markNamespace: async (name, entry) => {
      namespaces[name] = entry;
    },
    keptWritten: () => listed,
    dropKept: async () => {
      listed = undefined;
    },
  };
}

export function passingDeps(overrides: Partial<ChainDeps> = {}): ChainDeps {
  const ok = (result: string): StepResult => ({ result, message: result });
  const closes = ["paused", "removed", "not proved"];
  return {
    installAndLogin: async () => undefined,
    open: async () => ok("open"),
    pause: async () => ok("paused"),
    close: async () => ok(closes.shift() ?? "not proved"),
    applyVault: async (name) =>
      ok(name === "kore-local" ? "applied" : "refused"),
    applyCredential: async () => ok("applied"),
    applyMadeUp: async () => ok("applied"),
    applySecretsApi: async () => ok("applied"),
    readChecks: async () => ok("read"),
    writeMadeUp: async () => ok("written"),
    restart: async () => ok("restarted"),
    ...overrides,
  };
}

export function commandDeps(overrides: Partial<CommandDeps> = {}): CommandDeps {
  return {
    print: vi.fn(),
    error: vi.fn(),
    loadRepository: vi.fn(async () => localRepository),
    currentContext: vi.fn(async () => "k3d-kore-local"),
    openRecord: vi.fn(async () => memoryRecord()),
    buildDeps: vi.fn(() => passingDeps()),
    ...overrides,
  };
}
