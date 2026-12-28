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
const closedOff: SubstrateSettings = { ...closed, sandboxApi: false };
const opened: SubstrateSettings = {
  storeWrites: true,
  bootstrapOwners: [
    "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup",
  ],
  sandboxApi: false,
};

const successOrder = [
  "close api off",
  "proof passed",
  "open api off",
  "work",
  "close api off",
  "proof passed",
  "verify",
  "close api on",
];

function passingConditions(): SubstrateStartPorts["conditions"] {
  return {
    "no actor has a sign-in": vi.fn(async () => true),
    "no actor has the state suspended": vi.fn(async () => true),
    "no local snapshot waits for an upload": vi.fn(async () => true),
  };
}

function fakePorts(
  overrides: Partial<SubstrateStartPorts> = {},
  failOpening = false,
) {
  const events: string[] = [];
  let live: SubstrateSettings = closed;
  const ports = {
    readSettings: vi.fn(async () => live),
    applySettings: vi.fn(async (settings: SubstrateSettings) => {
      if (failOpening && settings.storeWrites) {
        throw new Error("writes refused");
      }
      events.push(
        `${settings.storeWrites ? "open" : "close"} api ${settings.sandboxApi ? "on" : "off"}`,
      );
      live = settings;
    }),
    conditions: passingConditions(),
    readClosedProof: vi.fn(async () => {
      events.push("proof passed");
      return {
        owners: ["kore-no-bootstrap-owner"],
        storeMountsClosedFile: true,
      };
    }),
    work: vi.fn(async () => {
      events.push("work");
    }),
    verify: vi.fn(async () => {
      events.push("verify");
    }),
    ...overrides,
  } satisfies SubstrateStartPorts;
  return { ports, events, live: () => live };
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
  test("an ordinary start with the sandbox API on opens nothing and does not run the work", async () => {
    const { ports, events } = fakePorts();

    await startSubstrate({
      environment: kindLocal,
      ...inputs,
      needed: false,
      ports,
    });

    expect(events).toEqual(["proof passed"]);
    expect(ports.work).not.toHaveBeenCalled();
    expect(ports.verify).not.toHaveBeenCalled();
  });

  test("turns the sandbox API off, opens, records, closes, verifies, and turns the sandbox API on last", async () => {
    const { ports, events } = fakePorts();

    await startSubstrate({ environment: kindLocal, ...inputs, ports });

    expect(events).toEqual(successOrder);
    expect(vi.mocked(ports.applySettings).mock.calls[1]?.[0]).toEqual(opened);
  });

  test("the sandbox API is never on before a passing close proof", async () => {
    const { ports, events } = fakePorts();

    await startSubstrate({ environment: kindLocal, ...inputs, ports });

    const proof = events.indexOf("proof passed");
    const apiOn = events.indexOf("close api on");
    expect(proof).toBeGreaterThanOrEqual(0);
    expect(apiOn).toBeGreaterThan(proof);
    expect(events.filter((event) => event.endsWith("api on"))).toHaveLength(1);
  });

  test("the sandbox API stays off when the close proof cannot be read", async () => {
    const { ports, events, live } = fakePorts({
      readClosedProof: vi.fn(async () => {
        throw new Error("proof unreadable");
      }),
    });

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow("proof unreadable");
    expect(events.filter((event) => event.endsWith("api on"))).toEqual([]);
    expect(live().sandboxApi).toBe(false);
  });
});

describe("startSubstrate on kore-local when a check or the work fails", () => {
  test("names the condition that is not true, and opens nothing", async () => {
    const { ports, events } = fakePorts();
    vi.mocked(ports.conditions["no actor has a sign-in"]).mockResolvedValue(
      false,
    );

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow(/no actor has a sign-in.*Nothing was opened/s);
    expect(events).toEqual(["close api off", "proof passed"]);
    expect(ports.work).not.toHaveBeenCalled();
  });

  test("a condition that cannot be read counts as not true", async () => {
    const { ports, events } = fakePorts();
    vi.mocked(
      ports.conditions["no local snapshot waits for an upload"],
    ).mockRejectedValue(new Error("connection refused"));

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow(
      /no local snapshot waits for an upload.*connection refused/s,
    );
    expect(events).not.toContain("open api off");
    expect(ports.work).not.toHaveBeenCalled();
  });

  test("closes and proves after an error in the middle of the work, and keeps the sandbox API off", async () => {
    const { ports, events } = fakePorts({
      work: vi.fn(async () => {
        events.push("work");
        throw new Error("setup Job failed");
      }),
    });

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow("setup Job failed");
    expect(events).toEqual([
      "close api off",
      "proof passed",
      "open api off",
      "work",
      "close api off",
      "proof passed",
    ]);
    expect(ports.verify).not.toHaveBeenCalled();
  });

  test("keeps the sandbox API off when verify fails after a passing close proof", async () => {
    const { ports, events, live } = fakePorts({
      verify: vi.fn(async () => {
        throw new Error("verify result different");
      }),
    });

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow("verify result different");
    expect(events.filter((event) => event.endsWith("api on"))).toEqual([]);
    expect(live().sandboxApi).toBe(false);
  });
});

describe("startSubstrate when the opening throws on kore-local", () => {
  test("closes and proves after the opening throws, and rethrows the opening error", async () => {
    const { ports, events } = fakePorts({}, true);

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow("writes refused");
    expect(ports.work).not.toHaveBeenCalled();
    expect(events).toEqual([
      "close api off",
      "proof passed",
      "close api off",
      "proof passed",
    ]);
  });
});

describe("startSubstrate recovery and the close proof on kore-local", () => {
  test("a killed run is closed by the next start before any condition is checked", async () => {
    const { ports, events } = fakePorts();
    vi.mocked(ports.readSettings).mockResolvedValue(opened);

    await startSubstrate({
      environment: kindLocal,
      ...inputs,
      needed: false,
      ports,
    });

    expect(events).toEqual(["close api off", "proof passed", "close api on"]);
    expect(ports.conditions["no actor has a sign-in"]).not.toHaveBeenCalled();
  });

  test("a rerun after a failed verify keeps the sandbox API off, and the rerun never turns it on", async () => {
    const { ports, events } = fakePorts({
      verify: vi.fn(async () => {
        throw new Error("verify result different");
      }),
    });

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow("verify result different");
    events.splice(0);
    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow("verify result different");

    expect(events).toEqual([
      "proof passed",
      "open api off",
      "work",
      "close api off",
      "proof passed",
    ]);
  });

  test("reads the close proof before any condition, even when the live values look closed", async () => {
    const { ports, events } = fakePorts({
      readSettings: vi.fn(async () => closedOff),
      readClosedProof: vi.fn(async () => {
        throw new Error("proof unreadable");
      }),
    });

    await expect(
      startSubstrate({ environment: kindLocal, ...inputs, ports }),
    ).rejects.toThrow("proof unreadable");
    expect(ports.conditions["no actor has a sign-in"]).not.toHaveBeenCalled();
    expect(ports.work).not.toHaveBeenCalled();
    expect(events).toEqual(["close api off"]);
  });

  test("ends red and leaves the sandbox API off when the close proof is missing", async () => {
    const { ports, events, live } = fakePorts({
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
    expect(events.filter((event) => event.endsWith("api on"))).toEqual([]);
    expect(live().sandboxApi).toBe(false);
  });
});
