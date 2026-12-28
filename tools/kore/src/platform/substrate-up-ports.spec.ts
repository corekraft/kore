import { describe, expect, test } from "vitest";
import { applyFor } from "./substrate-up-config.js";
import { goldenPorts, sharedPorts } from "./substrate-up-ports.js";
import {
  fakeCluster,
  fixedClock,
  upRepository,
} from "./substrate-up-support.js";

const template = "sandbox-0123456789ab";
const kubeContext = "k3d-kore-local";
const openOwner =
  "system:serviceaccount:agent-runtime-substrate-setup:substrate-setup";
const closed = {
  storeWrites: false,
  bootstrapOwners: ["kore-no-bootstrap-owner"],
  sandboxApi: false,
};

function applyOver(cluster: ReturnType<typeof fakeCluster>) {
  return applyFor(
    upRepository("local"),
    { runner: cluster.runner, kubeContext },
    cluster.files,
    closed,
  );
}

describe("sharedPorts", () => {
  test("reads the settings the cluster holds", async () => {
    const cluster = fakeCluster({ storeWrites: true, owners: [openOwner] });

    await expect(
      sharedPorts(applyOver(cluster)).readSettings(),
    ).resolves.toEqual({
      storeWrites: true,
      bootstrapOwners: [openOwner],
      sandboxApi: false,
    });
  });

  test("applies closed settings to the cluster", async () => {
    const cluster = fakeCluster({ storeWrites: true, owners: [openOwner] });

    await sharedPorts(applyOver(cluster)).applySettings(closed);

    expect(cluster.state.storeWrites).toBe(false);
    expect(cluster.state.owners).toEqual(["kore-no-bootstrap-owner"]);
  });

  test("reads a closed proof: the api owners and whether the store mounts the closed file", async () => {
    const cluster = fakeCluster();

    await expect(
      sharedPorts(applyOver(cluster)).readClosedProof(),
    ).resolves.toEqual({
      owners: ["kore-no-bootstrap-owner"],
      storeMountsClosedFile: true,
    });
  });
});

describe("goldenPorts", () => {
  test("verify records the marker of the template when the verify Job ends with result equal", async () => {
    const cluster = fakeCluster();
    const rendered = {
      templateName: template,
      namespaces: {
        cron: "ate-system",
        ledger: "agent-runtime-substrate-setup",
      },
    };

    await goldenPorts(applyOver(cluster), rendered, fixedClock).verify();

    expect(cluster.state.markerTemplate).toBe(template);
  });
});
