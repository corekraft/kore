import { describe, expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository } from "./platform-support.js";
import { fakeCluster, upRepository } from "./substrate-up-support.js";
import {
  closeKilledWindow,
  type SubstrateSettings,
} from "./substrate-start.js";
import { closeKilledWindowOnUp } from "./substrate-up.js";

const kindLocal = fakeRepository({
  name: "local",
  provider: "k3d",
  kubeContext: "k3d-kore-local",
  k3d: { clusterName: "kore-local" },
}).environment;
const nonprod = fakeRepository({
  name: "nonprod",
  provider: "managed",
  kubeContext: "nonprod",
}).environment;
const opened: SubstrateSettings = {
  storeWrites: true,
  bootstrapOwners: [
    "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup",
  ],
  sandboxApi: false,
};
const closed: SubstrateSettings = {
  storeWrites: false,
  bootstrapOwners: ["kore-no-bootstrap-owner"],
  sandboxApi: false,
};

function ports(live: SubstrateSettings) {
  return {
    readSettings: vi.fn(async () => live),
    applySettings: vi.fn(async () => undefined),
    readClosedProof: vi.fn(async () => ({
      owners: ["kore-no-bootstrap-owner"],
      storeMountsClosedFile: true,
    })),
  };
}

describe("closeKilledWindow on kore-local", () => {
  test("a window a killed run left open is closed and proved before anything else", async () => {
    const fakes = ports(opened);

    await closeKilledWindow(kindLocal, fakes);

    expect(fakes.applySettings).toHaveBeenCalledWith(closed);
    expect(fakes.readClosedProof).toHaveBeenCalledTimes(1);
  });

  test("a window that is already closed is left alone", async () => {
    const fakes = ports(closed);

    await closeKilledWindow(kindLocal, fakes);

    expect(fakes.applySettings).not.toHaveBeenCalled();
    expect(fakes.readClosedProof).not.toHaveBeenCalled();
  });
});

describe("closeKilledWindow on another environment", () => {
  test("kore-nonprod reads no window and changes nothing", async () => {
    const fakes = ports(opened);

    await closeKilledWindow(nonprod, fakes);

    expect(fakes.readSettings).not.toHaveBeenCalled();
    expect(fakes.applySettings).not.toHaveBeenCalled();
  });
});

describe("closeKilledWindowOnUp", () => {
  test("on kore-local with an open window, the close writes the closed values and proves them", async () => {
    const cluster = fakeCluster({
      owners: [
        "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup",
      ],
      storeWrites: true,
    });

    await closeKilledWindowOnUp(upRepository(), cluster.runner, {
      files: cluster.files,
    });

    expect(cluster.state.storeWrites).toBe(false);
    expect(cluster.state.owners).toEqual(["kore-no-bootstrap-owner"]);
  });

  test("on a fresh kore-local with no substrate release yet, the close reads helm, finds nothing and writes nothing", async () => {
    const calls: string[][] = [];
    const runner: Runner = {
      async run(command, args) {
        calls.push([command, ...args]);
        throw new CommandError(command, args, {
          stdout: "",
          stderr: "Error: release: not found",
          code: 1,
        });
      },
    };

    await expect(
      closeKilledWindowOnUp(upRepository(), runner),
    ).resolves.toBeUndefined();
    expect(calls.every((call) => call[1] === "get")).toBe(true);
  });

  test("on kore-nonprod the close reads and writes nothing", async () => {
    const runner: Runner = {
      run: vi.fn(async () => {
        throw new Error("no call expected");
      }),
    };

    await closeKilledWindowOnUp(upRepository("nonprod"), runner);

    expect(runner.run).not.toHaveBeenCalled();
  });
});
