import { describe, expect, test, vi } from "vitest";
import { CommandError, type Runner } from "../runtime/index.js";
import { fakeRepository } from "./platform-support.js";
import { fakeCluster, upRepository } from "./substrate-up-support.js";
import {
  closeKilledWindow,
  type SubstrateSettings,
} from "./substrate-start.js";
import { fakeClock } from "./substrate-start-support.js";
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

interface Revision {
  revision: number;
  status: string;
  description: string;
}

const deployedClosed: Revision = {
  revision: 1,
  status: "deployed",
  description: "kore desired-state sha256:closed",
};

function ok(stdout: string) {
  return { stdout, stderr: "", code: 0 };
}

function helmRunner(releases: Record<string, Revision[]>) {
  const calls: string[][] = [];
  const history = { ...releases };
  const runner: Runner = {
    async run(command, args) {
      calls.push([command, ...args]);
      const release = (args[0] === "get" ? args[2] : args[1]) ?? "";
      const revisions = history[release];
      if (revisions === undefined) {
        throw new CommandError(command, args, {
          stdout: "",
          stderr: "Error: release: not found",
          code: 1,
        });
      }
      if (args[0] === "history") {
        return ok(JSON.stringify(revisions));
      }
      if (args[0] === "get") {
        return ok("{}");
      }
      if (args[0] === "rollback") {
        history[release] = [
          ...revisions,
          { ...deployedClosed, revision: revisions.length + 1 },
        ];
      }
      return ok("");
    },
  };
  return { runner, calls };
}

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

  test("a window that the values and the cluster both show closed is left alone", async () => {
    const fakes = ports(closed);

    await closeKilledWindow(kindLocal, fakes, fakeClock());

    expect(fakes.applySettings).not.toHaveBeenCalled();
    expect(fakes.readClosedProof).toHaveBeenCalledTimes(1);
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

  test("on a fresh kore-local with neither release installed, the close reads helm, finds nothing and writes nothing", async () => {
    const { runner, calls } = helmRunner({});

    await expect(
      closeKilledWindowOnUp(upRepository(), runner),
    ).resolves.toBeUndefined();
    expect(calls.length).toBeGreaterThan(0);
    expect(
      calls.every((call) => call[1] === "history" || call[1] === "get"),
    ).toBe(true);
  });

  test("on kore-local with the substrate release installed and the service release absent, the close checks the service and writes nothing", async () => {
    const { runner, calls } = helmRunner({
      "kore-agent-substrate": [deployedClosed],
    });

    await expect(
      closeKilledWindowOnUp(upRepository(), runner),
    ).resolves.toBeUndefined();
    expect(calls).toContainEqual(
      expect.arrayContaining(["get", "values", "kore-agent-runtime"]),
    );
    expect(
      calls.some((call) =>
        ["upgrade", "rollback", "uninstall"].includes(call[1] ?? ""),
      ),
    ).toBe(false);
  });

  test("on kore-local a pending substrate release is rolled back to its closed revision before the window is read", async () => {
    const { runner, calls } = helmRunner({
      "kore-agent-substrate": [
        { ...deployedClosed, status: "superseded" },
        {
          revision: 2,
          status: "pending-upgrade",
          description: "kore substrate values sha256:killed",
        },
      ],
    });

    await closeKilledWindowOnUp(upRepository(), runner);

    const rollback = calls.findIndex((call) => call[1] === "rollback");
    const read = calls.findIndex((call) => call[1] === "get");
    expect(calls[rollback]).toEqual(
      expect.arrayContaining(["kore-agent-substrate", "1"]),
    );
    expect(rollback).toBeGreaterThan(-1);
    expect(rollback).toBeLessThan(read);
  });

  test("on kore-nonprod the close reads and writes nothing", async () => {
    const runner = {
      run: vi.fn(async () => {
        throw new Error("no call expected");
      }),
    } satisfies Runner;

    await closeKilledWindowOnUp(upRepository("nonprod"), runner);

    expect(runner.run).not.toHaveBeenCalled();
  });
});
