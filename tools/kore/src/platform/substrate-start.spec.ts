import { describe, expect, test, vi } from "vitest";
import { fakeRepository } from "./platform-support.js";
import {
  startSubstrate,
  substrateStartApplies,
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
const otherLocal = fakeRepository(
  {
    name: "local",
    provider: "k3d",
    kubeContext: "k3d-other",
    k3d: { clusterName: "other" },
  },
  "/repo",
).environment;
const nonprod = fakeRepository(
  { name: "nonprod", provider: "managed", kubeContext: "nonprod" },
  "/repo",
).environment;
const prod = fakeRepository(
  { name: "prod", provider: "managed", kubeContext: "prod" },
  "/repo",
).environment;

const closed: SubstrateSettings = {
  storeWrites: false,
  bootstrapOwners: ["kore-no-bootstrap-owner"],
  sandboxApi: true,
};
const opened: SubstrateSettings = {
  storeWrites: true,
  bootstrapOwners: [
    "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup",
  ],
  sandboxApi: false,
};

function passingConditions(): SubstrateStartPorts["conditions"] {
  return {
    "no actor has a sign-in": vi.fn(async () => true),
    "no actor has the state suspended": vi.fn(async () => true),
    "no local snapshot waits for an upload": vi.fn(async () => true),
  };
}

function fakePorts(overrides: Partial<SubstrateStartPorts> = {}) {
  const calls: string[] = [];
  let live: SubstrateSettings = closed;
  const ports: SubstrateStartPorts = {
    readSettings: vi.fn(async () => live),
    applySettings: vi.fn(async (settings: SubstrateSettings) => {
      calls.push(settings.storeWrites ? "open" : "close");
      live = settings;
    }),
    conditions: passingConditions(),
    readClosedProof: vi.fn(async () => ({
      owners: ["kore-no-bootstrap-owner"],
      storeMountsClosedFile: true,
    })),
    work: vi.fn(async () => {
      calls.push("work");
    }),
    ...overrides,
  };
  return { ports, calls, live: () => live };
}

const inputs = { needed: true, configuredSettings: closed } as const;

describe("substrateStartApplies", () => {
  test("applies only to the k3d cluster named kore-local", () => {
    expect(substrateStartApplies(kindLocal)).toBe(true);
    expect(substrateStartApplies(otherLocal)).toBe(false);
    expect(substrateStartApplies(nonprod)).toBe(false);
    expect(substrateStartApplies(prod)).toBe(false);
  });
});

describe("startSubstrate on another cluster", () => {
  test("refuses an opening on kore-nonprod, kore-prod and another local cluster, and calls no port", async () => {
    for (const environment of [nonprod, prod, otherLocal]) {
      const { ports } = fakePorts();
      await expect(
        startSubstrate({ environment, ...inputs, ports }),
      ).rejects.toThrow(/applies only to the k3d cluster kore-local/);
      expect(ports.applySettings).not.toHaveBeenCalled();
      expect(ports.work).not.toHaveBeenCalled();
    }
  });
});

describe("startSubstrate on kore-local", () => {
  test("an ordinary start opens nothing and does not run the work", async () => {
    const { ports, calls } = fakePorts();

    await startSubstrate({
      environment: kindLocal,
      ...inputs,
      needed: false,
      ports,
    });

    expect(calls).toEqual([]);
    expect(ports.work).not.toHaveBeenCalled();
  });

  test("opens both, with the sandbox API off, before the work runs, and closes after success", async () => {
    const { ports, calls } = fakePorts();

    await startSubstrate({ environment: kindLocal, ...inputs, ports });

    expect(calls).toEqual(["open", "work", "close"]);
    expect(vi.mocked(ports.applySettings).mock.calls[0]?.[0]).toEqual(opened);
    expect(vi.mocked(ports.applySettings).mock.calls.at(-1)?.[0]).toEqual(
      closed,
    );
  });
});

describe("startSubstrate on kore-local when a check or the work fails", () => {
  test("names the condition that is not true, and opens nothing", async () => {
    const { ports, calls } = fakePorts();
    vi.mocked(ports.conditions["no actor has a sign-in"]).mockResolvedValue(
      false,
    );

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow(/no actor has a sign-in.*Nothing was opened/s);
    expect(calls).toEqual([]);
    expect(ports.work).not.toHaveBeenCalled();
  });

  test("a condition that cannot be read counts as not true", async () => {
    const { ports, calls } = fakePorts();
    vi.mocked(
      ports.conditions["no local snapshot waits for an upload"],
    ).mockRejectedValue(new Error("connection refused"));

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow(
      /no local snapshot waits for an upload.*connection refused/s,
    );
    expect(calls).toEqual([]);
  });

  test("closes both after an error in the middle of the work, and rethrows it", async () => {
    const { ports, calls } = fakePorts({
      work: vi.fn(async () => {
        throw new Error("setup Job failed");
      }),
    });

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow("setup Job failed");
    expect(calls).toEqual(["open", "close"]);
    expect(vi.mocked(ports.applySettings).mock.calls.at(-1)?.[0]).toEqual(
      closed,
    );
  });

  test("a killed run is closed by the next start before any condition is checked", async () => {
    const { ports, calls } = fakePorts();
    vi.mocked(ports.readSettings).mockResolvedValue(opened);

    await startSubstrate({
      environment: kindLocal,
      ...inputs,
      needed: false,
      ports,
    });

    expect(calls).toEqual(["close"]);
    expect(ports.conditions["no actor has a sign-in"]).not.toHaveBeenCalled();
  });

  test("ends red and leaves the sandbox API off when the close proof is missing", async () => {
    const { ports, live } = fakePorts({
      readClosedProof: vi.fn(async () => ({
        owners: [
          "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup",
        ],
        storeMountsClosedFile: true,
      })),
    });

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow(/close.*kore-no-bootstrap-owner.*sandbox API stays off/s);
    expect(live().sandboxApi).toBe(false);
  });
});
