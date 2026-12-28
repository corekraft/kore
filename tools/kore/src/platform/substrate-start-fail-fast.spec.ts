import { describe, expect, test, vi } from "vitest";
import { FailFastError } from "./fail-fast.js";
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

describe("startSubstrate when the work hits a fail-fast stop on kore-local", () => {
  test("closes and proves the opening, keeps the sandbox API off, and rethrows the stop", async () => {
    const stop = new FailFastError(
      "pod agent-runtime-cron-0 is stuck in ImagePullBackOff",
    );
    const events: string[] = [];
    let live: SubstrateSettings = closed;
    const ports = {
      readSettings: vi.fn(async () => live),
      applySettings: vi.fn(async (settings: SubstrateSettings) => {
        events.push(
          `${settings.storeWrites ? "open" : "close"} api ${settings.sandboxApi ? "on" : "off"}`,
        );
        live = settings;
      }),
      conditions: {
        "no actor has a sign-in": vi.fn(async () => true),
        "no actor has the state suspended": vi.fn(async () => true),
        "no local snapshot waits for an upload": vi.fn(async () => true),
      },
      readClosedProof: vi.fn(async () => {
        events.push("proof passed");
        return {
          owners: ["kore-no-bootstrap-owner"],
          storeMountsClosedFile: true,
        };
      }),
      work: vi.fn(async () => {
        events.push("work");
        throw stop;
      }),
      verify: vi.fn(async () => {
        events.push("verify");
      }),
    } satisfies SubstrateStartPorts;

    await expect(
      startSubstrate({
        environment: kindLocal,
        needed: true,
        configuredSettings: closed,
        ports,
      }),
    ).rejects.toBe(stop);
    expect(events).toEqual([
      "proof passed",
      "close api off",
      "open api off",
      "work",
      "close api off",
      "proof passed",
    ]);
    expect(ports.verify).not.toHaveBeenCalled();
  });
});
