import { reasonOf, type ProofCalls } from "./openbao-local-login-calls.js";
import {
  proofContext,
  proofNamespace,
  proofRelease,
} from "./openbao-local-login-names.js";
import { credentialNamespace } from "./openbao-local-chain-stacks.js";
import { madeUpNamespace } from "./openbao-local-chain-made-up.js";
import {
  probeOfCalls,
  type NamespaceEntry,
  type NamespaceProbe,
} from "./openbao-local-chain-namespaces.js";

export const removalOrder: readonly string[] = [
  credentialNamespace,
  madeUpNamespace,
  proofNamespace,
];

export interface KeptWritten {
  namespaceUid: string;
  paths: string[];
}

export interface KeptRecord {
  keptWritten: () => KeptWritten | undefined;
  dropKept: () => Promise<void>;
}

export interface WayBackPort {
  currentContext: () => Promise<string>;
  uidOf: (name: string) => Promise<string | undefined>;
  releaseExists: (release: string, namespace: string) => Promise<boolean>;
  uninstall: (release: string, namespace: string) => Promise<void>;
  deleteNamespace: (name: string) => Promise<void>;
}

export interface WayBackRecord {
  namespaceEntry: (name: string) => NamespaceEntry | undefined;
  forgetNamespace: (name: string) => Promise<void>;
  writtenPaths: () => string[];
  keptWritten: () => KeptWritten | undefined;
  startAgain: (kept: KeptWritten | undefined) => Promise<void>;
}

export interface WayBackDeps {
  port: WayBackPort;
  record: WayBackRecord | undefined;
  print: (line: string) => void;
  error: (line: string) => void;
}

interface Planned {
  name: string;
  uid: string;
  gone: boolean;
}

const noRecord =
  "No record of a chain run stands in .kore/openbao-local-chain/, so the way back cannot tell which namespaces the run made. Nothing is removed. Ask the lead how to proceed.";

async function checkedContext(port: WayBackPort): Promise<void> {
  const context = await port.currentContext();
  if (context !== proofContext) {
    throw new Error(
      `The way back runs only on ${proofContext}, and the current context is ${context}. Nothing is removed. Switch to ${proofContext}, then run mise run secrets-local-chain-way-back again.`,
    );
  }
}

async function planOf(
  port: WayBackPort,
  record: WayBackRecord,
  print: WayBackDeps["print"],
): Promise<Planned[]> {
  const planned: Planned[] = [];
  for (const name of removalOrder) {
    const entry = record.namespaceEntry(name);
    if (entry === undefined) {
      print(`namespace ${name}: not in the record, kept`);
    } else if (!entry.createdByRun) {
      print(`namespace ${name}: existed before the run, kept`);
    } else {
      const uid = await port.uidOf(name);
      if (uid !== undefined && uid !== entry.uid) {
        throw new Error(
          `The namespace ${name} in ${proofContext} has the uid ${uid}, but the run recorded ${entry.uid}. It is another object, so nothing is removed. Ask the lead how to proceed.`,
        );
      }
      planned.push({ name, uid: entry.uid, gone: uid === undefined });
    }
  }
  return planned;
}

async function planFor(
  deps: WayBackDeps,
): Promise<{ record: WayBackRecord; planned: Planned[] }> {
  if (deps.record === undefined) {
    throw new Error(noRecord);
  }
  await checkedContext(deps.port);
  return {
    record: deps.record,
    planned: await planOf(deps.port, deps.record, deps.print),
  };
}

async function confirmUids(
  port: WayBackPort,
  planned: readonly Planned[],
): Promise<void> {
  for (const { name, uid, gone } of planned) {
    const current = await port.uidOf(name);
    if (!gone && current !== uid) {
      throw new Error(
        `The namespace ${name} changed its uid to ${current ?? "none"} after the plan, so it is another object. Nothing else is removed. Ask the lead how to proceed.`,
      );
    }
  }
}

async function removeInOrder(
  deps: WayBackDeps,
  record: WayBackRecord,
  planned: readonly Planned[],
  removed: string[],
): Promise<void> {
  const release = planned.some(
    ({ name, gone }) => name === proofNamespace && !gone,
  );
  if (
    release &&
    (await deps.port.releaseExists(proofRelease, proofNamespace))
  ) {
    await deps.port.uninstall(proofRelease, proofNamespace);
  }
  for (const { name, gone } of planned) {
    if (!gone) {
      await deps.port.deleteNamespace(name);
    }
    await record.forgetNamespace(name);
    removed.push(name);
    deps.print(
      gone ? `namespace ${name}: already gone` : `namespace ${name}: removed`,
    );
  }
}

function printLeft(print: WayBackDeps["print"]): void {
  print(
    "The store and its volume go with (or stay in) the namespace openbao. No Vault delete runs.",
  );
}

function unionOf(
  first: readonly string[],
  second: readonly string[],
): string[] {
  return [...new Set([...first, ...second])];
}

async function keptWritesOf(
  port: WayBackPort,
  record: WayBackRecord,
): Promise<KeptWritten | undefined> {
  const uid = await port.uidOf(proofNamespace);
  if (uid === undefined) {
    return undefined;
  }
  const kept = record.keptWritten();
  const recordedUid =
    kept?.namespaceUid ?? record.namespaceEntry(proofNamespace)?.uid;
  if (recordedUid !== uid) {
    return undefined;
  }
  return {
    namespaceUid: uid,
    paths: unionOf(record.writtenPaths(), kept?.paths ?? []),
  };
}

async function finish(deps: WayBackDeps, record: WayBackRecord): Promise<void> {
  await record.startAgain(await keptWritesOf(deps.port, record));
}

async function removeAndReport(
  deps: WayBackDeps,
  record: WayBackRecord,
  planned: readonly Planned[],
): Promise<number> {
  const removed: string[] = [];
  try {
    await confirmUids(deps.port, planned);
    await removeInOrder(deps, record, planned, removed);
  } catch (error) {
    deps.error(
      `The way back stopped: ${reasonOf(error)}. Nothing else is tried.`,
    );
    for (const { name } of planned) {
      if (!removed.includes(name)) {
        deps.error(`The namespace ${name} stays in ${proofContext}.`);
      }
    }
    printLeft(deps.error);
    return 1;
  }
  await finish(deps, record);
  deps.print("The way back is done.");
  printLeft(deps.print);
  return 0;
}

export async function runChainWayBack(deps: WayBackDeps): Promise<number> {
  let plan: Awaited<ReturnType<typeof planFor>>;
  try {
    plan = await planFor(deps);
  } catch (error) {
    deps.error(reasonOf(error));
    return 1;
  }
  if (plan.planned.length === 0) {
    await finish(deps, plan.record);
    deps.print(
      "Nothing to remove: the record holds no namespace that a chain run made and that still stands. The record is cleared, and a kept openbao namespace keeps its list of written paths, so a new start runs every step.",
    );
    return 0;
  }
  return removeAndReport(deps, plan.record, plan.planned);
}

export async function reconcileKeptWrites(
  probe: NamespaceProbe,
  record: KeptRecord,
  print: (line: string) => void,
): Promise<void> {
  const kept = record.keptWritten();
  if (kept === undefined) {
    return;
  }
  const uid = await probe.uidOf(proofNamespace);
  if (uid !== kept.namespaceUid) {
    await record.dropKept();
    print(
      `The kept list of written paths is dropped: the namespace ${proofNamespace} has the uid ${uid ?? "none"}, not ${kept.namespaceUid}, so every path is written again.`,
    );
  }
}

export function kubeWayBackPort(calls: ProofCalls): WayBackPort {
  const probe = probeOfCalls(calls);
  return {
    currentContext: async () =>
      (
        await calls.call("config current-context", "kubectl", [
          "config",
          "current-context",
        ])
      ).trim(),
    uidOf: (name) => probe.uidOf(name),
    releaseExists: async (release, namespace) =>
      (
        await calls.helm("list", [
          "list",
          "--namespace",
          namespace,
          "--kube-context",
          proofContext,
          "--filter",
          `^${release}$`,
          "--short",
        ])
      ).trim() !== "",
    uninstall: async (release, namespace) => {
      await calls.helm("uninstall", [
        "uninstall",
        release,
        "--namespace",
        namespace,
        "--kube-context",
        proofContext,
        "--wait",
        "--timeout",
        "10m",
      ]);
    },
    deleteNamespace: async (name) => {
      await calls.kubectl("delete namespace", [
        "delete",
        "namespace",
        name,
        "--ignore-not-found",
        "--wait=true",
      ]);
    },
  };
}
