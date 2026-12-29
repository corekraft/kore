import { describe, expect, test } from "vitest";
import { fakeComponent } from "./platform-support.js";
import { realFiles, type SubstrateFiles } from "./substrate-apply.js";
import {
  applyFor,
  configuredSettingsFor,
  filesFor,
  substrateReleaseTargets,
} from "./substrate-up-config.js";
import { fakeCluster, upRepository } from "./substrate-up-support.js";

const kubeContext = "k3d-kore-local";

function filesReading(text: string | undefined): SubstrateFiles {
  return { read: () => text, write: () => undefined };
}

describe("substrateReleaseTargets", () => {
  test("lists the substrate release in its namespace, then the service release in its namespace", () => {
    const targets = substrateReleaseTargets(upRepository("local")).map(
      (target) => [target.name, target.namespace],
    );

    expect(targets).toEqual([
      ["kore-agent-substrate", "ate-system"],
      ["kore-agent-runtime", "agent-runtime--nonprod"],
    ]);
  });
});

describe("filesFor", () => {
  test("uses the real files when the options name none", () => {
    expect(filesFor({})).toBe(realFiles);
  });

  test("uses the files the options name", () => {
    const files = filesReading(undefined);

    expect(filesFor({ files })).toBe(files);
  });
});

describe("configuredSettingsFor", () => {
  test("reads the sandbox API from the agent-runtime flags file of the environment", () => {
    const flags = JSON.stringify({
      flags: { "agent-runtime.sandbox-api": true },
    });

    expect(
      configuredSettingsFor(upRepository("local"), filesReading(flags)),
    ).toEqual({
      storeWrites: false,
      bootstrapOwners: ["kore-no-bootstrap-owner"],
      sandboxApi: true,
    });
  });

  test("keeps the sandbox API off when the environment has no flags file", () => {
    expect(
      configuredSettingsFor(upRepository("local"), filesReading(undefined)),
    ).toEqual({
      storeWrites: false,
      bootstrapOwners: ["kore-no-bootstrap-owner"],
      sandboxApi: false,
    });
  });
});

describe("applyFor", () => {
  test("carries the cluster reads, the files and the namespace of the service", () => {
    const cluster = fakeCluster();
    const configured = {
      storeWrites: false,
      bootstrapOwners: ["kore-no-bootstrap-owner"],
      sandboxApi: false,
    };

    const apply = applyFor(
      upRepository("local"),
      { runner: cluster.runner, kubeContext },
      cluster.files,
      configured,
    );

    expect(apply.runner).toBe(cluster.runner);
    expect(apply.files).toBe(cluster.files);
    expect(apply.serviceNamespace).toBe("agent-runtime--nonprod");
    expect(apply.configured).toBe(configured);
  });

  test("its watch runs a callback whose commands reach the cluster", async () => {
    const cluster = fakeCluster();
    const configured = {
      storeWrites: false,
      bootstrapOwners: ["kore-no-bootstrap-owner"],
      sandboxApi: false,
    };
    const apply = applyFor(
      upRepository("local"),
      { runner: cluster.runner, kubeContext },
      cluster.files,
      configured,
    );

    await apply.watch(
      fakeComponent({ name: "kore-agent-substrate", namespace: "ate-system" }),
      (guarded) => guarded.run("kubectl", ["get", "job"], { capture: true }),
    );

    expect(cluster.calls).toEqual(["kubectl get job"]);
  });
});
