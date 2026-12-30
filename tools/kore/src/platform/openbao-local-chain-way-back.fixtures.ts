import { vi } from "vitest";
import type { NamespaceEntry } from "./openbao-local-chain-namespaces.js";
import type {
  KeptWritten,
  WayBackDeps,
  WayBackPort,
  WayBackRecord,
} from "./openbao-local-chain-way-back.js";

export const made = (uid: string): NamespaceEntry => ({
  createdByRun: true,
  uid,
});
export const kept = (uid: string): NamespaceEntry => ({
  createdByRun: false,
  uid,
});

export function portWith(
  uids: Record<string, string | undefined>,
  context = "k3d-kore-local",
): WayBackPort {
  return {
    currentContext: vi.fn(async () => context),
    uidOf: vi.fn(async (name: string) => uids[name]),
    releaseExists: vi.fn(async () => true),
    uninstall: vi.fn(async () => undefined),
    deleteNamespace: vi.fn(async () => undefined),
  };
}

export function recordWith(
  entries: Record<string, NamespaceEntry>,
  written: string[] = [],
  keptList?: KeptWritten,
): WayBackRecord & {
  stored: Record<string, NamespaceEntry>;
} {
  const stored = { ...entries };
  let listed = keptList;
  return {
    stored,
    namespaceEntry: (name) => stored[name],
    forgetNamespace: vi.fn(async (name: string) => {
      delete stored[name];
    }),
    writtenPaths: () => [...written],
    keptWritten: () => listed,
    startAgain: vi.fn(async (next: KeptWritten | undefined) => {
      for (const name of Object.keys(stored)) {
        delete stored[name];
      }
      written.splice(0);
      listed = next;
    }),
  };
}

export const runOfAll = {
  "kore-credential-provider": made("uid-credential"),
  "kore-made-up": made("uid-made-up"),
  openbao: made("uid-openbao"),
};
export const standing = {
  "kore-credential-provider": "uid-credential",
  "kore-made-up": "uid-made-up",
  openbao: "uid-openbao",
};

export function deps(
  port: WayBackPort,
  record: WayBackRecord | undefined,
): WayBackDeps {
  return { port, record, print: vi.fn(), error: vi.fn() };
}
