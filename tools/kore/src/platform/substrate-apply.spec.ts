import { describe, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";
import type { RunResult } from "../runtime/index.js";
import { desiredFingerprint } from "./fingerprint.js";
import {
  applySubstrateSettings,
  substrateReleaseValuesFile,
  type SubstrateApply,
  type SubstrateFiles,
} from "./substrate-apply.js";
import {
  substrateSetupOwner,
  type SubstrateSettings,
} from "./substrate-start.js";

const root = "/repo";
const image =
  "ghcr.io/corekraft/agent-runtime/agent-runtime-service@sha256:" +
  "a".repeat(64);
const closed: SubstrateSettings = {
  storeWrites: false,
  bootstrapOwners: ["kore-no-bootstrap-owner"],
  sandboxApi: true,
};
const opened: SubstrateSettings = {
  storeWrites: true,
  bootstrapOwners: [substrateSetupOwner],
  sandboxApi: false,
};

function repositoryWithComponents(): Repository {
  return {
    ...fakeRepository(
      {
        name: "local",
        kubeContext: "k3d-kore-local",
        platform: { domain: "kore.internal", organizationId: "platform" },
      },
      root,
    ),
    versions: { components: {} },
    catalog: {
      components: [
        fakeComponent({
          name: "kore-agent-substrate",
          kind: "local-chart",
          chart: "infra/charts/platform-substrate",
          namespace: "ate-system",
        }),
        fakeComponent({
          name: "kore-agent-runtime",
          kind: "local-chart",
          chart: "infra/charts/agent-runtime",
          namespace: "agent-runtime--nonprod",
        }),
      ],
    },
  } as unknown as Repository;
}

function recordingFiles(): SubstrateFiles & { written: Map<string, string> } {
  const written = new Map<string, string>();
  return {
    written,
    read: () => undefined,
    write: (path, text) => {
      written.set(path, text);
    },
  };
}

function apply(overrides: Partial<SubstrateApply> = {}) {
  const ok: RunResult = { stdout: "", stderr: "", code: 0 };
  const runner = {
    run: vi.fn(
      async (_command: string, _args: readonly string[]): Promise<RunResult> =>
        ok,
    ),
  };
  const files = recordingFiles();
  const deps: SubstrateApply = {
    repository: repositoryWithComponents(),
    runner,
    reads: { runner, kubeContext: "k3d-kore-local" },
    files,
    serviceNamespace: "agent-runtime--nonprod",
    setupImage: () => image,
    ...overrides,
  };
  return { ...deps, runner, files };
}

describe("substrateReleaseValuesFile", () => {
  test("names the store writes, the setup owner and the digest-pinned setup image when the setup owner is opened", () => {
    expect(JSON.parse(substrateReleaseValuesFile(opened, () => image))).toEqual(
      {
        store: { substrateWrites: true },
        apiServer: { bootstrapOwners: [substrateSetupOwner] },
        setup: { image },
      },
    );
  });

  test("names no setup image when the owners are closed", () => {
    expect(JSON.parse(substrateReleaseValuesFile(closed, () => image))).toEqual(
      {
        store: { substrateWrites: false },
        apiServer: { bootstrapOwners: ["kore-no-bootstrap-owner"] },
      },
    );
  });
});

describe("applySubstrateSettings", () => {
  test("upgrades kore-agent-substrate with the release values, then kore-agent-runtime with the sandbox API, then waits for the service rollout", async () => {
    const deps = apply();

    await applySubstrateSettings(deps, opened);

    const commands = deps.runner.run.mock.calls.map(([command, args]) =>
      [command, ...(args as string[])].join(" "),
    );
    const helmCommands = commands.filter((command) =>
      command.startsWith("helm "),
    );
    expect(helmCommands[0]).toMatch(
      /^helm upgrade --install kore-agent-substrate .*--values \/repo\/\.kore\/tmp\/substrate-release\.json --description kore desired-state sha256:/,
    );
    expect(helmCommands[1]).toMatch(
      /^helm upgrade --install kore-agent-runtime .*--values \/repo\/\.kore\/tmp\/substrate-sandbox-api\.json --description kore desired-state sha256:/,
    );
    expect(commands.at(-1)).toBe(
      "kubectl --context k3d-kore-local rollout status deployment/agent-runtime -n agent-runtime--nonprod --timeout=600s",
    );
  });

  test("gives each upgrade the description reconcile computes for its release, so the next platform up sees no drift", async () => {
    const deps = apply();

    await applySubstrateSettings(deps, opened);

    const [substrate, service] = deps.repository.catalog.components;
    const descriptions = deps.runner.run.mock.calls
      .filter(([command]) => command === "helm")
      .map(([, args]) => {
        const list = args as string[];
        return list[list.indexOf("--description") + 1];
      });
    expect(descriptions).toEqual([
      desiredFingerprint(deps.repository, substrate!, {}),
      desiredFingerprint(deps.repository, service!, {}),
    ]);
  });

  test("writes the sandbox API off in its own values file while the store is opened", async () => {
    const deps = apply();

    await applySubstrateSettings(deps, opened);

    expect(
      deps.files.written.get("/repo/.kore/tmp/substrate-sandbox-api.json"),
    ).toBe('{"flags":{"agent-runtime.sandbox-api":false}}');
    expect(
      JSON.parse(
        deps.files.written.get("/repo/.kore/tmp/substrate-release.json")!,
      ),
    ).toMatchObject({ store: { substrateWrites: true } });
  });

  test("a refused upgrade of kore-agent-substrate stops the apply before the sandbox API changes", async () => {
    const deps = apply();
    deps.runner.run.mockRejectedValueOnce(
      new Error("helm refused the release"),
    );

    await expect(applySubstrateSettings(deps, opened)).rejects.toThrow(
      "helm refused the release",
    );
    expect(deps.runner.run).toHaveBeenCalledTimes(1);
  });

  test("refuses a catalog with no kore-agent-substrate component, and names the catalog file", async () => {
    const deps = apply({
      repository: {
        ...repositoryWithComponents(),
        catalog: { components: [] },
      } as unknown as Repository,
    });

    await expect(applySubstrateSettings(deps, closed)).rejects.toThrow(
      /kore-agent-substrate.*infra\/catalog\/components\.yaml/s,
    );
    expect(deps.runner.run).not.toHaveBeenCalled();
  });
});
