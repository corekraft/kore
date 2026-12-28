import { describe, expect, test } from "vitest";
import type { Runner } from "../runtime/index.js";
import { startAgentSubstrateOnUp } from "./substrate-up.js";
import {
  fakeCluster,
  fixedClock,
  renderedChartWithoutSetup,
  upRepository,
} from "./substrate-up-support.js";
import { substrateSetupOwner } from "./substrate-start.js";

const template = "sandbox-0123456789ab";
const substrateUpgrade = "helm upgrade --install kore-agent-substrate";
const serviceUpgrade = "helm upgrade --install kore-agent-runtime";
const closedOwners = ["kore-no-bootstrap-owner"];
const opened = {
  storeWrites: true,
  owners: [substrateSetupOwner],
  sandboxApi: false,
};

function indexOf(calls: string[], text: string, after = -1): number {
  return calls.findIndex((call, index) => index > after && call.includes(text));
}

describe("startAgentSubstrateOnUp when a flag is off or the environment is not kore-local", () => {
  test("runs no command unless both the agent-substrate and the agent-runtime-service flags are on", async () => {
    for (const features of [
      { "agent-runtime-service": true },
      { "agent-substrate": true },
      {},
    ]) {
      const cluster = fakeCluster();

      await startAgentSubstrateOnUp(
        upRepository("local", features),
        cluster.runner,
        { files: cluster.files, clock: fixedClock },
      );

      expect(cluster.calls).toEqual([]);
    }
  });

  test("runs no command on kore-nonprod, even with both flags on", async () => {
    const cluster = fakeCluster();

    await startAgentSubstrateOnUp(upRepository("nonprod"), cluster.runner, {
      files: cluster.files,
      clock: fixedClock,
    });

    expect(cluster.calls).toEqual([]);
  });
});

describe("startAgentSubstrateOnUp after a killed run", () => {
  test("closes the open window before any other step, runs no golden Job, and leaves the store closed", async () => {
    const cluster = fakeCluster({ ...opened, markerTemplate: template });

    await startAgentSubstrateOnUp(upRepository(), cluster.runner, {
      files: cluster.files,
      clock: fixedClock,
    });

    expect(indexOf(cluster.calls, "create job")).toBe(-1);
    expect(indexOf(cluster.calls, substrateUpgrade)).toBeLessThan(
      indexOf(cluster.calls, "get pods"),
    );
    expect(cluster.state.storeWrites).toBe(false);
    expect(cluster.state.owners).toEqual(closedOwners);
    const releases = cluster.writes
      .filter(([path]) => path.endsWith("substrate-release.json"))
      .map(([, text]) => text);
    expect(
      releases.some((text) => text.includes('"substrateWrites":true')),
    ).toBe(false);
  });

  test("restores the configured sandbox API after the close proof, when the environment turns it on", async () => {
    const cluster = fakeCluster({
      ...opened,
      sandboxApi: true,
      markerTemplate: template,
      flagFile: '{"flags":{"agent-runtime.sandbox-api":true}}',
    });

    await startAgentSubstrateOnUp(upRepository(), cluster.runner, {
      files: cluster.files,
      clock: fixedClock,
    });

    expect(cluster.state.sandboxApi).toBe(true);
    expect(indexOf(cluster.calls, "get pods")).toBeLessThan(
      indexOf(
        cluster.calls,
        serviceUpgrade,
        indexOf(cluster.calls, "get pods"),
      ),
    );
  });
});

describe("startAgentSubstrateOnUp when the plan cannot be read", () => {
  test("closes the open window with the sandbox API off, even when the flag file turns it on, and rethrows the read error", async () => {
    const cluster = fakeCluster({
      ...opened,
      rendered: "key: [unclosed",
      flagFile: '{"flags":{"agent-runtime.sandbox-api":true}}',
    });

    await expect(
      startAgentSubstrateOnUp(upRepository(), cluster.runner, {
        files: cluster.files,
        clock: fixedClock,
      }),
    ).rejects.toThrow(/did not render/);
    const sandboxWrites = cluster.writes
      .filter(([path]) => path.endsWith("substrate-sandbox-api.json"))
      .map(([, text]) => text);
    expect(sandboxWrites.at(-1)).toContain('"agent-runtime.sandbox-api":false');
    expect(cluster.state.sandboxApi).toBe(false);
    expect(cluster.state.storeWrites).toBe(false);
    expect(cluster.state.owners).toEqual(closedOwners);
  });
});

describe("startAgentSubstrateOnUp when the close also fails after a plan error", () => {
  test("names both the plan error and the close error, and the rerun", async () => {
    const cluster = fakeCluster({ ...opened, rendered: "key: [unclosed" });
    const refusingClose: Runner = {
      run: (command, args, options) =>
        command === "helm" &&
        args.includes("upgrade") &&
        args.includes("kore-agent-substrate")
          ? Promise.reject(new Error("helm refused the close"))
          : cluster.runner.run(command, args, options),
    };

    await expect(
      startAgentSubstrateOnUp(upRepository(), refusingClose, {
        files: cluster.files,
        clock: fixedClock,
      }),
    ).rejects.toThrow(
      /did not render.*close of Agent Substrate also failed: helm refused the close.*helm get values kore-agent-runtime --namespace \S+ --kube-context k3d-kore-local --all.*kore platform up --environment local again/s,
    );
  });
});

describe("startAgentSubstrateOnUp with a golden build needed", () => {
  test("opens only kore-agent-substrate with no setup image of its own, records and verifies while open, and writes the marker last", async () => {
    const cluster = fakeCluster({
      ledgerReads: [[], ["s3://b/atespaces/a/tags/new"]],
    });

    await startAgentSubstrateOnUp(upRepository(), cluster.runner, {
      files: cluster.files,
      clock: fixedClock,
    });

    const openRelease = cluster.writes.find(([path]) =>
      path.endsWith("substrate-release.json"),
    )?.[1];
    expect(JSON.parse(openRelease ?? "")).toEqual({
      store: { substrateWrites: true },
      apiServer: { bootstrapOwners: [substrateSetupOwner] },
    });
    const sandboxFiles = cluster.writes
      .filter(([path]) => path.endsWith("substrate-sandbox-api.json"))
      .map(([, text]) => text);
    expect(sandboxFiles[0]).toBe(
      '{"flags":{"agent-runtime.sandbox-api":false}}',
    );
    const record = indexOf(cluster.calls, "create job golden-digest-record-7");
    const recordLogs = indexOf(
      cluster.calls,
      "logs job/golden-digest-record-7",
    );
    const closing = indexOf(cluster.calls, substrateUpgrade, recordLogs);
    expect(
      indexOf(cluster.calls, "create configmap kore-local-golden-run"),
    ).toBeLessThan(record);
    expect(closing).toBeGreaterThan(recordLogs);
    expect(closing).toBeLessThan(
      indexOf(cluster.calls, "create job golden-digest-verify-7"),
    );
    expect(
      indexOf(cluster.calls, "create configmap kore-local-golden-build"),
    ).toBeGreaterThan(
      indexOf(cluster.calls, "logs job/golden-digest-verify-7"),
    );
    expect(cluster.state.markerTemplate).toBe(template);
    expect(cluster.state.storeWrites).toBe(false);
    expect(cluster.state.sandboxApi).toBe(false);
  });

  test("a rendered chart with no substrate-setup ConfigMap closes an open window first, and opens nothing", async () => {
    const cluster = fakeCluster({
      ...opened,
      rendered: renderedChartWithoutSetup,
    });

    await expect(
      startAgentSubstrateOnUp(upRepository(), cluster.runner, {
        files: cluster.files,
        clock: fixedClock,
      }),
    ).rejects.toThrow(/substrate-setup.*sandbox\.image/s);
    expect(cluster.state.storeWrites).toBe(false);
    expect(indexOf(cluster.calls, "create job")).toBe(-1);
  });

  test("an ordinary start with the marker present changes nothing and opens nothing", async () => {
    const cluster = fakeCluster({ markerTemplate: template });

    await startAgentSubstrateOnUp(upRepository(), cluster.runner, {
      files: cluster.files,
      clock: fixedClock,
    });

    expect(indexOf(cluster.calls, "helm upgrade")).toBe(-1);
    expect(indexOf(cluster.calls, "create job")).toBe(-1);
  });
});
