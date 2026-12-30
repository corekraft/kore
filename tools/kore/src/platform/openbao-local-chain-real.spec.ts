import { describe, expect, test, vi } from "vitest";
import { RecordingRunner } from "../runtime/index.js";
import { realNamespaces, realWayBack } from "./openbao-local-chain-real.js";

vi.mock("./openbao-local-login-live.js", () => ({
  nodeFiles: {
    exists: async () => false,
    read: async () => "",
    write: async () => undefined,
    makeDirectory: async () => undefined,
    remove: async () => undefined,
  },
}));

describe("realNamespaces", () => {
  test("reads the uid of a chain namespace from the cluster", async () => {
    const runner = new RecordingRunner([
      { stdout: "uid-openbao", stderr: "", code: 0 },
    ]);

    expect(await realNamespaces(runner).uidOf("openbao")).toBe("uid-openbao");
  });
});

describe("realWayBack", () => {
  test("answers no record when the chain's state directory holds none", async () => {
    const wayBack = realWayBack(
      new RecordingRunner(),
      "/repo/.kore/openbao-local-chain",
    );

    expect(await wayBack.record()).toBeUndefined();
  });

  test("gives the way back the cluster port of the chain's context", async () => {
    const runner = new RecordingRunner([
      { stdout: "k3d-kore-local\n", stderr: "", code: 0 },
    ]);

    const context = await realWayBack(
      runner,
      "/repo/.kore/openbao-local-chain",
    ).port.currentContext();

    expect(context).toBe("k3d-kore-local");
  });
});
