import { describe, expect, test, vi } from "vitest";
import { fakeRepository } from "./platform-support.js";
import {
  closeKilledWindow,
  closeWithSandboxApiOff,
  startSubstrate,
  type SubstrateSettings,
  type SubstrateStartPorts,
} from "./substrate-start.js";
import { fakeClock } from "./substrate-start-support.js";

const kindLocal = fakeRepository(
  {
    name: "local",
    provider: "k3d",
    kubeContext: "k3d-kore-local",
    k3d: { clusterName: "kore-local" },
  },
  "/repo",
).environment;

const setupOwner =
  "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup";
const closed: SubstrateSettings = {
  storeWrites: false,
  bootstrapOwners: ["kore-no-bootstrap-owner"],
  sandboxApi: true,
};
const closedOff: SubstrateSettings = { ...closed, sandboxApi: false };
const proven = {
  owners: ["kore-no-bootstrap-owner"],
  storeMountsClosedFile: true,
};
const stillOpen = { owners: [setupOwner], storeMountsClosedFile: true };

function fakePorts(
  overrides: Partial<SubstrateStartPorts> = {},
  settings: SubstrateSettings = closed,
) {
  let live = settings;
  return {
    readSettings: vi.fn(async () => live),
    applySettings: vi.fn(async (next: SubstrateSettings) => {
      live = next;
    }),
    conditions: {
      "no actor has a sign-in": vi.fn(async () => true),
      "no actor has the state suspended": vi.fn(async () => true),
      "no local snapshot waits for an upload": vi.fn(async () => true),
    },
    readClosedProof: vi.fn(async () => proven),
    work: vi.fn(async () => undefined),
    verify: vi.fn(async () => undefined),
    ...overrides,
  } satisfies SubstrateStartPorts;
}

describe("closeKilledWindow closes again unless the values and the cluster both prove the closed state", () => {
  test("closes again when the values say closed but the owners still name the setup account", async () => {
    const ports = fakePorts(
      {},
      { ...closed, bootstrapOwners: [setupOwner], sandboxApi: false },
    );

    await closeKilledWindow(kindLocal, ports, fakeClock());

    expect(ports.applySettings).toHaveBeenCalledWith(closedOff);
  });

  test("closes again and fails when the cluster does not prove the closed state", async () => {
    const ports = fakePorts({ readClosedProof: vi.fn(async () => stillOpen) });

    await expect(
      closeKilledWindow(kindLocal, ports, fakeClock()),
    ).rejects.toThrow(/not proven/);
    expect(ports.applySettings).toHaveBeenCalledWith(closedOff);
  });

  test("closes again when the values say closed and the proof read throws once", async () => {
    const readClosedProof = vi.fn(async () => proven);
    readClosedProof.mockRejectedValueOnce(new Error("the proof read failed"));
    const ports = fakePorts({ readClosedProof });

    await closeKilledWindow(kindLocal, ports, fakeClock());

    expect(ports.applySettings).toHaveBeenLastCalledWith(closedOff);
  });
});

describe("startSubstrate reads the conditions with the sandbox API as it was", () => {
  test("leaves the sandbox API on, and opens nothing, when a condition is not true", async () => {
    const ports = fakePorts();
    vi.mocked(
      ports.conditions["no actor has the state suspended"],
    ).mockResolvedValue(false);

    await expect(
      startSubstrate({
        environment: kindLocal,
        needed: true,
        configuredSettings: closed,
        ports,
        clock: fakeClock(),
      }),
    ).rejects.toThrow(/The sandbox API is on/);
    expect(ports.applySettings).not.toHaveBeenCalled();
    expect(ports.work).not.toHaveBeenCalled();
  });

  test("turns the sandbox API off and reads the conditions a second time before it opens", async () => {
    const ports = fakePorts();

    await startSubstrate({
      environment: kindLocal,
      needed: true,
      configuredSettings: closed,
      ports,
      clock: fakeClock(),
    });

    expect(ports.conditions["no actor has a sign-in"]).toHaveBeenCalledTimes(2);
    expect(vi.mocked(ports.applySettings).mock.calls[0]?.[0]).toEqual(
      closedOff,
    );
    expect(ports.work).toHaveBeenCalledTimes(1);
  });

  test("refuses to open when a condition turns false after the sandbox API goes off", async () => {
    const ports = fakePorts();
    vi.mocked(ports.conditions["no actor has a sign-in"])
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    await expect(
      startSubstrate({
        environment: kindLocal,
        needed: true,
        configuredSettings: closed,
        ports,
        clock: fakeClock(),
      }),
    ).rejects.toThrow(/The sandbox API is off/);
    expect(ports.work).not.toHaveBeenCalled();
    expect(
      vi
        .mocked(ports.applySettings)
        .mock.calls.some(([next]) => next.storeWrites),
    ).toBe(false);
  });
});

describe("the close proof is read again while a pod is ending, for 60 seconds at most", () => {
  test("passes once the owner that an ending pod still names is gone", async () => {
    let reads = 0;
    const ports = fakePorts({
      readClosedProof: vi.fn(async () => {
        reads += 1;
        return reads < 4 ? stillOpen : proven;
      }),
    });

    await closeWithSandboxApiOff(ports, fakeClock());

    expect(reads).toBe(4);
  });

  test("fails after 60 seconds of reads when the closed state is never proven", async () => {
    const ports = fakePorts({ readClosedProof: vi.fn(async () => stillOpen) });
    const clock = fakeClock();

    await expect(closeWithSandboxApiOff(ports, clock)).rejects.toThrow(
      "not proven within 60 seconds",
    );
    expect(clock.elapsed()).toBe(60000);
    expect(ports.applySettings).toHaveBeenLastCalledWith(closedOff);
  });

  test("ends red and leaves the sandbox API off when the close proof is missing", async () => {
    const ports = fakePorts({ readClosedProof: vi.fn(async () => stillOpen) });

    await expect(
      startSubstrate({
        environment: kindLocal,
        needed: true,
        configuredSettings: closed,
        ports,
        clock: fakeClock(),
      }),
    ).rejects.toThrow(/close.*kore-no-bootstrap-owner.*sandbox API stays off/s);
    expect(ports.applySettings).toHaveBeenLastCalledWith(closedOff);
  });
});
