import { describe, expect, test, vi } from "vitest";
import { RecordingRunner } from "../runtime/index.js";
import { ProofCalls } from "./openbao-local-login-calls.js";
import type { NamespaceEntry } from "./openbao-local-chain-namespaces.js";
import {
  kubeWayBackPort,
  runChainWayBack,
  type WayBackPort,
  type WayBackRecord,
} from "./openbao-local-chain-way-back.js";

const made = (uid: string): NamespaceEntry => ({ createdByRun: true, uid });
const kept = (uid: string): NamespaceEntry => ({ createdByRun: false, uid });

function portWith(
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

function recordWith(entries: Record<string, NamespaceEntry>): WayBackRecord & {
  stored: Record<string, NamespaceEntry>;
} {
  const stored = { ...entries };
  return {
    stored,
    namespaceEntry: (name) => stored[name],
    forgetNamespace: vi.fn(async (name: string) => {
      delete stored[name];
    }),
    startAgain: vi.fn(async () => {
      for (const name of Object.keys(stored)) {
        delete stored[name];
      }
    }),
  };
}

const runOfAll = {
  "kore-credential-provider": made("uid-credential"),
  "kore-made-up": made("uid-made-up"),
  openbao: made("uid-openbao"),
};
const standing = {
  "kore-credential-provider": "uid-credential",
  "kore-made-up": "uid-made-up",
  openbao: "uid-openbao",
};

function deps(port: WayBackPort, record: WayBackRecord | undefined) {
  return { port, record, print: vi.fn(), error: vi.fn() };
}

describe("runChainWayBack: removing what the run made", () => {
  test("removes the credential, made-up and openbao namespaces in that order, and uninstalls the openbao release first", async () => {
    const port = portWith(standing);
    const record = recordWith({
      "kore-credential-provider": runOfAll["kore-credential-provider"],
      "kore-made-up": runOfAll["kore-made-up"],
      openbao: runOfAll.openbao,
    });

    const code = await runChainWayBack(deps(port, record));

    expect(code).toBe(0);
    expect(vi.mocked(port.deleteNamespace).mock.calls).toEqual([
      ["kore-credential-provider"],
      ["kore-made-up"],
      ["openbao"],
    ]);
    expect(vi.mocked(port.uninstall).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(port.deleteNamespace).mock.invocationCallOrder[0]!,
    );
  });

  test("clears the record after a successful way back, so a new start runs every step", async () => {
    const record = recordWith({ openbao: runOfAll.openbao });

    await runChainWayBack(deps(portWith(standing), record));

    expect(record.startAgain).toHaveBeenCalledTimes(1);
    expect(record.stored).toEqual({});
  });

  test("runs the second way back on a cleared record: it removes nothing and returns zero", async () => {
    const port = portWith(standing);
    const record = recordWith({ openbao: runOfAll.openbao });
    await runChainWayBack(deps(port, record));
    vi.mocked(port.deleteNamespace).mockClear();

    const code = await runChainWayBack(deps(port, record));

    expect(code).toBe(0);
    expect(port.deleteNamespace).not.toHaveBeenCalled();
  });

  test("records a namespace that is already gone as gone, and does not try to delete it", async () => {
    const port = portWith({ openbao: "uid-openbao" });
    const record = recordWith({
      "kore-credential-provider": runOfAll["kore-credential-provider"],
      openbao: runOfAll.openbao,
    });

    const code = await runChainWayBack(deps(port, record));

    expect(code).toBe(0);
    expect(port.deleteNamespace).toHaveBeenCalledTimes(1);
    expect(port.deleteNamespace).toHaveBeenCalledWith("openbao");
    expect(record.stored).toEqual({});
  });
});

describe("runChainWayBack: the cases it refuses", () => {
  test("refuses another context, names both contexts, and removes nothing", async () => {
    const port = portWith(standing, "k3d-kore-other");
    const d = deps(port, recordWith({ openbao: runOfAll.openbao }));

    const code = await runChainWayBack(d);

    expect(code).toBe(1);
    expect(d.error).toHaveBeenCalledWith(
      expect.stringContaining(
        "The way back runs only on k3d-kore-local, and the current context is k3d-kore-other.",
      ),
    );
    expect(port.deleteNamespace).not.toHaveBeenCalled();
  });

  test("refuses a namespace whose uid is not the one the run recorded, and removes nothing", async () => {
    const port = portWith({ ...standing, openbao: "uid-replaced" });
    const d = deps(port, recordWith({ ...runOfAll }));

    const code = await runChainWayBack(d);

    expect(code).toBe(1);
    expect(d.error).toHaveBeenCalledWith(
      expect.stringContaining("It is another object, so nothing is removed."),
    );
    expect(port.deleteNamespace).not.toHaveBeenCalled();
  });

  test("keeps a namespace that existed before the run, and never deletes it", async () => {
    const port = portWith(standing);
    const record = recordWith({
      "kore-credential-provider": kept("uid-credential"),
      openbao: runOfAll.openbao,
    });
    const d = deps(port, record);

    const code = await runChainWayBack(d);

    expect(code).toBe(0);
    expect(port.deleteNamespace).toHaveBeenCalledTimes(1);
    expect(port.deleteNamespace).toHaveBeenCalledWith("openbao");
    expect(d.print).toHaveBeenCalledWith(
      "namespace kore-credential-provider: existed before the run, kept",
    );
  });

  test("leaves the openbao release alone when the openbao namespace existed before the run", async () => {
    const port = portWith(standing);
    const record = recordWith({ openbao: kept("uid-openbao") });

    await runChainWayBack(deps(port, record));

    expect(port.uninstall).not.toHaveBeenCalled();
    expect(port.deleteNamespace).not.toHaveBeenCalled();
  });
});

describe("runChainWayBack: the refusals of the record and the deletes", () => {
  test("refuses with no record, names the record path, and removes nothing", async () => {
    const port = portWith(standing);
    const d = deps(port, undefined);

    const code = await runChainWayBack(d);

    expect(code).toBe(1);
    expect(d.error).toHaveBeenCalledWith(
      expect.stringContaining(
        "No record of a chain run stands in .kore/openbao-local-chain/",
      ),
    );
    expect(port.deleteNamespace).not.toHaveBeenCalled();
  });

  test("stops at a delete that fails, names the namespace that stays, and tries no later delete", async () => {
    const port = portWith(standing);
    vi.mocked(port.deleteNamespace).mockImplementation(async (name) => {
      if (name === "kore-made-up") {
        throw new Error("the namespace is still terminating");
      }
    });
    const record = recordWith({ ...runOfAll });
    const d = deps(port, record);

    const code = await runChainWayBack(d);

    expect(code).toBe(1);
    expect(port.deleteNamespace).toHaveBeenCalledTimes(2);
    expect(port.deleteNamespace).not.toHaveBeenCalledWith("openbao");
    expect(d.error).toHaveBeenCalledWith(
      expect.stringContaining("The way back stopped:"),
    );
    expect(d.error).toHaveBeenCalledWith(
      "The namespace kore-made-up stays in k3d-kore-local.",
    );
    expect(d.error).toHaveBeenCalledWith(
      "The namespace openbao stays in k3d-kore-local.",
    );
    expect(record.stored).toEqual({
      "kore-made-up": runOfAll["kore-made-up"],
      openbao: runOfAll.openbao,
    });
    expect(record.startAgain).not.toHaveBeenCalled();
  });
});

describe("kubeWayBackPort: the cluster calls of the way back", () => {
  test("looks up the openbao release only in its namespace and on the chain's context", async () => {
    const runner = new RecordingRunner([
      { stdout: "openbao\n", stderr: "", code: 0 },
    ]);

    const exists = await kubeWayBackPort(new ProofCalls(runner)).releaseExists(
      "openbao",
      "openbao",
    );

    expect(exists).toBe(true);
    expect(runner.calls[0]?.args).toEqual([
      "list",
      "--namespace",
      "openbao",
      "--kube-context",
      "k3d-kore-local",
      "--filter",
      "^openbao$",
      "--short",
    ]);
  });

  test("uninstalls the release with a wait and a ten minute timeout, on the chain's context", async () => {
    const runner = new RecordingRunner([{ stdout: "", stderr: "", code: 0 }]);

    await kubeWayBackPort(new ProofCalls(runner)).uninstall(
      "openbao",
      "openbao",
    );

    expect(runner.calls[0]?.args).toEqual([
      "uninstall",
      "openbao",
      "--namespace",
      "openbao",
      "--kube-context",
      "k3d-kore-local",
      "--wait",
      "--timeout",
      "10m",
    ]);
  });
});
