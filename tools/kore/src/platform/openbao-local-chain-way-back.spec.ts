import { describe, expect, test, vi } from "vitest";
import { runChainWayBack } from "./openbao-local-chain-way-back.js";
import {
  deps,
  kept,
  portWith,
  recordWith,
  runOfAll,
  standing,
} from "./openbao-local-chain-way-back.fixtures.js";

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
