import type { ProofCalls } from "./openbao-local-login-calls.js";
import { proofNamespace } from "./openbao-local-login-names.js";
import { credentialNamespace } from "./openbao-local-chain-stacks.js";
import { madeUpNamespace } from "./openbao-local-chain-made-up.js";

export const chainNamespaces: readonly string[] = [
  proofNamespace,
  credentialNamespace,
  madeUpNamespace,
];

export interface NamespaceEntry {
  createdByRun: boolean;
  uid: string;
}

export interface NamespaceProbe {
  uidOf: (name: string) => Promise<string | undefined>;
}

export interface NamespaceRecord {
  namespaceEntry: (name: string) => NamespaceEntry | undefined;
  markNamespace: (name: string, entry: NamespaceEntry) => Promise<void>;
}

async function uidsNow(
  probe: NamespaceProbe,
): Promise<Map<string, string | undefined>> {
  const uids = new Map<string, string | undefined>();
  for (const name of chainNamespaces) {
    uids.set(name, await probe.uidOf(name));
  }
  return uids;
}

async function recordChanges(
  probe: NamespaceProbe,
  record: NamespaceRecord,
  before: Map<string, string | undefined>,
): Promise<void> {
  for (const name of chainNamespaces) {
    if (record.namespaceEntry(name) !== undefined) {
      continue;
    }
    const uid = await probe.uidOf(name);
    if (uid === undefined) {
      continue;
    }
    await record.markNamespace(name, {
      createdByRun: before.get(name) === undefined,
      uid,
    });
  }
}

export async function watchNamespaces<T>(
  probe: NamespaceProbe,
  record: NamespaceRecord,
  body: () => Promise<T>,
): Promise<T> {
  const before = await uidsNow(probe);
  try {
    return await body();
  } finally {
    await recordChanges(probe, record, before);
  }
}

export function probeOfCalls(calls: ProofCalls): NamespaceProbe {
  return {
    uidOf: async (name) => {
      const uid = (
        await calls.kubectl("get namespace", [
          "get",
          "namespace",
          name,
          "--ignore-not-found",
          "--output",
          "jsonpath={.metadata.uid}",
        ])
      ).trim();
      return uid === "" ? undefined : uid;
    },
  };
}
