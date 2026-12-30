import { describe, expect, test, vi } from "vitest";
import { RecordingRunner } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import {
  chainNamespaces,
  probeOfCalls,
  watchNamespaces,
  type NamespaceEntry,
  type NamespaceProbe,
} from "./openbao-local-chain-namespaces.js";

const proofName = "openbao";
const credentialName = "kore-credential-provider";
const madeUpName = "kore-made-up";

function probeWith(uids: Record<string, string | undefined>): NamespaceProbe & {
  set: (name: string, uid: string | undefined) => void;
} {
  const current = { ...uids };
  return {
    uidOf: async (name) => current[name],
    set: (name, uid) => {
      current[name] = uid;
    },
  };
}

function memoryNamespaces(entries: Record<string, NamespaceEntry> = {}) {
  const stored = { ...entries };
  return {
    stored,
    namespaceEntry: (name: string) => stored[name],
    markNamespace: vi.fn(async (name: string, entry: NamespaceEntry) => {
      stored[name] = entry;
    }),
  };
}

describe("chainNamespaces", () => {
  test("names the proof, credential and made-up namespaces the chain makes", () => {
    expect(chainNamespaces).toEqual([
      "openbao",
      "kore-credential-provider",
      "kore-made-up",
    ]);
  });
});

describe("watchNamespaces: a namespace the run creates", () => {
  test("records a namespace that the body creates as made by the run, with its uid", async () => {
    const probe = probeWith({});
    const record = memoryNamespaces();

    await watchNamespaces(probe, record, async () => {
      probe.set(proofName, "uid-proof");
    });

    expect(record.stored[proofName]).toEqual({
      createdByRun: true,
      uid: "uid-proof",
    });
  });

  test("records a namespace made by the run even when the body fails after it", async () => {
    const probe = probeWith({});
    const record = memoryNamespaces();

    await expect(
      watchNamespaces(probe, record, async () => {
        probe.set(credentialName, "uid-credential");
        throw new Error("the step failed");
      }),
    ).rejects.toThrow("the step failed");

    expect(record.stored[credentialName]).toEqual({
      createdByRun: true,
      uid: "uid-credential",
    });
  });
});

describe("watchNamespaces: a namespace the run does not create", () => {
  test("records a namespace that stood before the run as kept, so the way back never removes it", async () => {
    const probe = probeWith({ [madeUpName]: "uid-before" });
    const record = memoryNamespaces();

    await watchNamespaces(probe, record, async () => undefined);

    expect(record.stored[madeUpName]).toEqual({
      createdByRun: false,
      uid: "uid-before",
    });
  });

  test("keeps the entry of an earlier start, and does not overwrite it", async () => {
    const earlier = { createdByRun: true, uid: "uid-earlier" };
    const probe = probeWith({ [proofName]: "uid-earlier" });
    const record = memoryNamespaces({ [proofName]: earlier });

    await watchNamespaces(probe, record, async () => undefined);

    expect(record.markNamespace).not.toHaveBeenCalled();
    expect(record.stored[proofName]).toEqual(earlier);
  });

  test("records nothing for a namespace that is absent after the run", async () => {
    const probe = probeWith({});
    const record = memoryNamespaces();

    await watchNamespaces(probe, record, async () => undefined);

    expect(record.markNamespace).not.toHaveBeenCalled();
  });
});

describe("probeOfCalls: the uid of a namespace", () => {
  test("reads the uid with kubectl, and answers none when the namespace is absent", async () => {
    const runner = new RecordingRunner([{ stdout: "", stderr: "", code: 0 }]);

    const uid = await probeOfCalls(new ProofCalls(runner)).uidOf(proofName);

    expect(uid).toBeUndefined();
    expect(runner.calls[0]?.args).toEqual([
      "--context",
      "k3d-kore-local",
      "get",
      "namespace",
      "openbao",
      "--ignore-not-found",
      "--output",
      "jsonpath={.metadata.uid}",
    ]);
  });

  test("answers the uid that kubectl prints", async () => {
    const runner = new RecordingRunner([
      { stdout: "uid-proof\n", stderr: "", code: 0 },
    ]);

    expect(await probeOfCalls(new ProofCalls(runner)).uidOf(proofName)).toBe(
      "uid-proof",
    );
  });
});
