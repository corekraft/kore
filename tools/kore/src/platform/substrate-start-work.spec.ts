import { describe, expect, test, vi } from "vitest";
import { fakeRepository } from "./platform-support.js";
import {
  startSubstrate,
  type SubstrateSettings,
  type SubstrateStartPorts,
} from "./substrate-start.js";

const kindLocal = fakeRepository(
  {
    name: "local",
    provider: "k3d",
    kubeContext: "k3d-kore-local",
    k3d: { clusterName: "kore-local" },
  },
  "/repo",
).environment;

const closed: SubstrateSettings = {
  storeWrites: false,
  bootstrapOwners: ["kore-no-bootstrap-owner"],
  sandboxApi: true,
};

function ports(overrides: Partial<SubstrateStartPorts>) {
  let live = closed;
  return {
    readSettings: vi.fn(async () => live),
    applySettings: vi.fn(async (settings: SubstrateSettings) => {
      live = settings;
    }),
    conditions: {
      "no actor has a sign-in": vi.fn(async () => true),
      "no actor has the state suspended": vi.fn(async () => true),
      "no local snapshot waits for an upload": vi.fn(async () => true),
    },
    readClosedProof: vi.fn(async () => ({
      owners: ["kore-no-bootstrap-owner"],
      storeMountsClosedFile: true,
    })),
    work: vi.fn(async () => undefined),
    verify: vi.fn(async () => undefined),
    ...overrides,
  } satisfies SubstrateStartPorts;
}

describe("startSubstrate when the work fails and the close fails too on kore-local", () => {
  test("throws one error that names the work failure, the close failure and the rerun", async () => {
    let proofs = 0;
    const fakes = ports({
      work: vi.fn(async () => {
        throw new Error("setup Job failed");
      }),
      readClosedProof: vi.fn(async () => {
        proofs += 1;
        if (proofs > 1) {
          throw new Error("the store pod has no rights volume");
        }
        return {
          owners: ["kore-no-bootstrap-owner"],
          storeMountsClosedFile: true,
        };
      }),
    });

    await expect(
      startSubstrate({
        environment: kindLocal,
        needed: true,
        configuredSettings: closed,
        ports: fakes,
      }),
    ).rejects.toThrow(
      /setup Job failed.*close of Agent Substrate also failed: the store pod has no rights volume.*kore platform up --environment local again/s,
    );
    expect(fakes.verify).not.toHaveBeenCalled();
  });
});
