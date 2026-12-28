import { describe, expect, test, vi } from "vitest";
import { CommandError, type Runner, type RunResult } from "../runtime/index.js";
import {
  clusterConditions,
  nodeNames,
  serviceRecords,
} from "./substrate-cluster.js";

const context = "k3d-kore-local";
const namespace = "agent-runtime--nonprod";
const node = "k3d-kore-local-server-0";
const claimCommand = `kubectl --context ${context} get pvc agent-runtime-records -n ${namespace} -o json`;
const volumeCommand = "kubectl --context k3d-kore-local get pv pvc-1 -o json";
const nodesCommand = `kubectl --context ${context} get nodes -o json`;
const volume = {
  spec: {
    local: { path: "/data/records" },
    nodeAffinity: {
      required: {
        nodeSelectorTerms: [
          {
            matchExpressions: [
              { key: "kubernetes.io/hostname", values: [node] },
            ],
          },
        ],
      },
    },
  },
};

interface Answer {
  stdout?: string;
  stderr?: string;
  code?: number;
}

function answering(answers: Record<string, Answer>): Runner {
  return {
    run: vi.fn(async (command: string, args: readonly string[]) => {
      const key = [command, ...args].join(" ");
      const answer = answers[key];
      if (answer === undefined) {
        throw new Error(`no answer for ${key}`);
      }
      const result: RunResult = {
        stdout: answer.stdout ?? "",
        stderr: answer.stderr ?? "",
        code: answer.code ?? 0,
      };
      if (result.code !== 0) {
        throw new CommandError(command, args, result);
      }
      return result;
    }),
  };
}

const claim = {
  spec: { volumeName: "pvc-1" },
};
const signedRecord = JSON.stringify({
  state: "HELD",
  runState: "RUNNING",
  spec: { signIn: true },
});

function reads(runner: Runner) {
  return { runner, kubeContext: context };
}

describe("serviceRecords", () => {
  test("a record with a sign-in on the node makes the sign-in condition false", async () => {
    const runner = answering({
      [claimCommand]: { stdout: JSON.stringify(claim) },
      [volumeCommand]: { stdout: JSON.stringify(volume) },
      [`docker exec ${node} ls -A /data/records`]: { stdout: "s1.json\n" },
      [`docker exec ${node} cat /data/records/s1.json`]: {
        stdout: signedRecord,
      },
    });

    const conditions = clusterConditions(reads(runner), namespace);

    await expect(conditions["no actor has a sign-in"]()).resolves.toBe(false);
  });

  test("no records claim, answered NotFound by the cluster, means no records", async () => {
    const runner = answering({
      [claimCommand]: {
        stderr:
          'Error from server (NotFound): persistentvolumeclaims "agent-runtime-records" not found',
        code: 1,
      },
    });

    expect(await serviceRecords(reads(runner), namespace)).toEqual([]);
  });

  test("a claim read that fails for another reason makes the sign-in condition throw", async () => {
    const runner = answering({
      [claimCommand]: { stderr: "connection refused", code: 1 },
    });

    const conditions = clusterConditions(reads(runner), namespace);

    await expect(conditions["no actor has a sign-in"]()).rejects.toThrow(
      /connection refused/,
    );
  });

  test("a volume with no local or host path is refused, and the message names the volume", async () => {
    const runner = answering({
      [claimCommand]: { stdout: JSON.stringify(claim) },
      [volumeCommand]: { stdout: JSON.stringify({ spec: {} }) },
    });

    await expect(serviceRecords(reads(runner), namespace)).rejects.toThrow(
      /volume pvc-1.*path/s,
    );
  });
});

const noRecordsClaim = {
  [claimCommand]: {
    stderr:
      'Error from server (NotFound): persistentvolumeclaims "agent-runtime-records" not found',
    code: 1,
  },
};
const actorsOn = (names: string) => ({
  [nodesCommand]: {
    stdout: JSON.stringify({ items: [{ metadata: { name: node } }] }),
  },
  [`docker exec ${node} ls -A /var/lib/ate/actors`]: { stdout: names },
});

describe("clusterConditions for the actors", () => {
  test("more actor directories than records that are not GONE makes the sign-in condition false", async () => {
    const runner = answering({
      ...noRecordsClaim,
      ...actorsOn("3f9c-uid-a\n7b21-uid-b\n"),
    });

    const conditions = clusterConditions(reads(runner), namespace);

    await expect(conditions["no actor has a sign-in"]()).resolves.toBe(false);
  });

  test("an actor directory with no record for it, when the claim is missing, makes the sign-in condition false", async () => {
    const runner = answering({
      ...noRecordsClaim,
      ...actorsOn("3f9c-uid-a\n"),
    });

    const conditions = clusterConditions(reads(runner), namespace);

    await expect(conditions["no actor has a sign-in"]()).resolves.toBe(false);
  });

  test("a GONE record does not cover an actor directory", async () => {
    const runner = answering({
      [claimCommand]: { stdout: JSON.stringify(claim) },
      [volumeCommand]: { stdout: JSON.stringify(volume) },
      [`docker exec ${node} ls -A /data/records`]: { stdout: "gone.json\n" },
      [`docker exec ${node} cat /data/records/gone.json`]: {
        stdout: JSON.stringify({ state: "GONE", spec: { signIn: false } }),
      },
      ...actorsOn("3f9c-uid-a\n"),
    });

    const conditions = clusterConditions(reads(runner), namespace);

    await expect(conditions["no actor has a sign-in"]()).resolves.toBe(false);
  });

  test("one record that is not GONE covers one actor directory, whatever their names are", async () => {
    const runner = answering({
      [claimCommand]: { stdout: JSON.stringify(claim) },
      [volumeCommand]: { stdout: JSON.stringify(volume) },
      [`docker exec ${node} ls -A /data/records`]: { stdout: "held.json\n" },
      [`docker exec ${node} cat /data/records/held.json`]: {
        stdout: JSON.stringify({ state: "WARM", spec: { signIn: false } }),
      },
      ...actorsOn("3f9c-uid-a\n"),
    });

    const conditions = clusterConditions(reads(runner), namespace);

    await expect(conditions["no actor has a sign-in"]()).resolves.toBe(true);
  });

  test("an actors directory the node says does not exist counts as no actors", async () => {
    const runner = answering({
      ...noRecordsClaim,
      [nodesCommand]: {
        stdout: JSON.stringify({ items: [{ metadata: { name: node } }] }),
      },
      [`docker exec ${node} ls -A /var/lib/ate/actors`]: {
        stderr:
          "ls: cannot access '/var/lib/ate/actors': No such file or directory",
        code: 2,
      },
    });

    const conditions = clusterConditions(reads(runner), namespace);

    await expect(conditions["no actor has a sign-in"]()).resolves.toBe(true);
  });
});

describe("serviceRecords when the records directory is missing", () => {
  test("a bound claim whose records directory the node says does not exist is refused, and the message names the path", async () => {
    const runner = answering({
      [claimCommand]: { stdout: JSON.stringify(claim) },
      [volumeCommand]: { stdout: JSON.stringify(volume) },
      [`docker exec ${node} ls -A /data/records`]: {
        stderr: "ls: cannot access '/data/records': No such file or directory",
        code: 2,
      },
    });

    await expect(serviceRecords(reads(runner), namespace)).rejects.toThrow(
      /\/data\/records.*does not exist/s,
    );
  });
});

describe("serviceRecords when the volume names no node", () => {
  test("refuses a volume with no node under nodeAffinity, and names the volume, the command and the rerun", async () => {
    const runner = answering({
      [claimCommand]: { stdout: JSON.stringify(claim) },
      [volumeCommand]: {
        stdout: JSON.stringify({ spec: { local: { path: "/data" } } }),
      },
    });

    await expect(serviceRecords(reads(runner), namespace)).rejects.toThrow(
      /volume pvc-1.*kubectl --context k3d-kore-local get pv pvc-1 -o yaml.*kore platform up --environment local again/s,
    );
  });
});

describe("nodeNames", () => {
  test("refuses a node with no name, and names the command to see it and the rerun", async () => {
    const runner = answering({
      [nodesCommand]: {
        stdout: JSON.stringify({ items: [{ metadata: {} }] }),
      },
    });

    await expect(nodeNames(reads(runner))).rejects.toThrow(
      /no name.*kubectl --context k3d-kore-local get nodes -o yaml.*kore platform up --environment local again/s,
    );
  });
});

describe("clusterConditions for the snapshots", () => {
  test("a snapshot directory the node says does not exist counts as empty", async () => {
    const runner = answering({
      [nodesCommand]: {
        stdout: JSON.stringify({ items: [{ metadata: { name: node } }] }),
      },
      [`docker exec ${node} ls -A /var/lib/ate/snapshots`]: {
        stderr:
          "ls: cannot access '/var/lib/ate/snapshots': No such file or directory",
        code: 2,
      },
    });

    const conditions = clusterConditions(reads(runner), namespace);

    await expect(
      conditions["no local snapshot waits for an upload"](),
    ).resolves.toBe(true);
  });

  test("a snapshot entry on a node makes the upload condition false", async () => {
    const runner = answering({
      [nodesCommand]: {
        stdout: JSON.stringify({ items: [{ metadata: { name: node } }] }),
      },
      [`docker exec ${node} ls -A /var/lib/ate/snapshots`]: {
        stdout: "snap-1\n",
      },
    });

    const conditions = clusterConditions(reads(runner), namespace);

    await expect(
      conditions["no local snapshot waits for an upload"](),
    ).resolves.toBe(false);
  });
});
