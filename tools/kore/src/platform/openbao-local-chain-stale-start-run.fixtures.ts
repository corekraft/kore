import { vi, type Mock } from "vitest";
import {
  runChainCommand,
  type CommandDeps,
} from "./openbao-local-chain-command.js";
import {
  localRepository,
  passingDeps,
} from "./openbao-local-chain-command.fixtures.js";
import {
  chainStateRoot,
  openChainRecord,
  readChainRecord,
} from "./openbao-local-chain-record.js";
import { realStartCheck } from "./openbao-local-chain-real-start.js";
import {
  runChainWayBack,
  type WayBackRecord,
} from "./openbao-local-chain-way-back.js";
import { nodeFiles } from "./openbao-local-login-live.js";
import { proofContext } from "./openbao-local-login-names.js";

export function clusterWith(uids: Record<string, string>) {
  const live = new Map(Object.entries(uids));
  return {
    uidOf: vi.fn(async (name: string) => live.get(name)),
    port: {
      currentContext: async () => proofContext,
      uidOf: async (name: string) => live.get(name),
      releaseExists: async () => false,
      uninstall: vi.fn(async () => undefined),
      deleteNamespace: async (name: string) => {
        live.delete(name);
      },
    },
  };
}

export type Cluster = ReturnType<typeof clusterWith>;

export function breakBeforeClearing(record: WayBackRecord): WayBackRecord {
  return {
    namespaceEntry: (name) => record.namespaceEntry(name),
    forgetNamespace: (name) => record.forgetNamespace(name),
    writtenPaths: () => record.writtenPaths(),
    keptWritten: () => record.keptWritten(),
    startAgain: async () => {
      throw new Error("the process stopped before the record was cleared");
    },
  };
}

export async function wayBack(
  root: string,
  cluster: Cluster,
  wrap: (record: WayBackRecord) => WayBackRecord = (record) => record,
): Promise<number> {
  const record = await readChainRecord(chainStateRoot(root), nodeFiles);
  return runChainWayBack({
    port: cluster.port,
    record: record === undefined ? undefined : wrap(record),
    print: vi.fn(),
    error: vi.fn(),
  });
}

export async function startRun(root: string, cluster: Cluster) {
  const printed: Mock = vi.fn();
  const errors: Mock = vi.fn();
  const installAndLogin = vi.fn(async () => undefined);
  const deps: CommandDeps = {
    print: printed,
    error: errors,
    loadRepository: async () => localRepository,
    currentContext: async () => proofContext,
    openRecord: () => openChainRecord(chainStateRoot(root), nodeFiles),
    buildDeps: () => passingDeps({ installAndLogin }),
    namespaces: { uidOf: cluster.uidOf },
    startCheck: realStartCheck(root, chainStateRoot(root)),
  };
  const code = await runChainCommand(["--apply"], deps);
  return { code, printed, errors, installAndLogin };
}

export function printedLines(printed: Mock): string[] {
  return printed.mock.calls.map((call) => String(call[0]));
}
