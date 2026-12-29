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
const closed: SubstrateSettings = {
  storeWrites: false,
  bootstrapOwners: ["kore-no-bootstrap-owner"],
  sandboxApi: true,
};
const closedOff: SubstrateSettings = { ...closed, sandboxApi: false };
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
        k3d: { clusterName: "kore-local" },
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
    configured: closedOff,
    watch: (_component, run) => run(runner),
    ...overrides,
  };
  return { ...deps, runner, files };
}

function helmDescriptions(deps: ReturnType<typeof apply>): string[] {
  return deps.runner.run.mock.calls
    .filter(([command]) => command === "helm")
    .map(([, args]) => {
      const list = args as string[];
      return list[list.indexOf("--description") + 1] ?? "";
    });
}

describe("substrateReleaseValuesFile", () => {
  test("names the store writes and the setup owner when the setup owner is opened, and no setup image", () => {
    expect(JSON.parse(substrateReleaseValuesFile(opened))).toEqual({
      store: { substrateWrites: true },
      apiServer: { bootstrapOwners: [substrateSetupOwner] },
    });
  });

  test("names the closed store and the closed owner when the owners are closed", () => {
    expect(JSON.parse(substrateReleaseValuesFile(closed))).toEqual({
      store: { substrateWrites: false },
      apiServer: { bootstrapOwners: ["kore-no-bootstrap-owner"] },
    });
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
      /^helm upgrade --install kore-agent-substrate .*--values \/repo\/\.kore\/tmp\/substrate-release\.json --description kore substrate values sha256:/,
    );
    expect(helmCommands[1]).toMatch(
      /^helm upgrade --install kore-agent-runtime .*--values \/repo\/\.kore\/tmp\/substrate-sandbox-api\.json --description kore desired-state sha256:/,
    );
    expect(commands.at(-1)).toBe(
      "kubectl --context k3d-kore-local rollout status deployment/agent-runtime -n agent-runtime--nonprod --timeout=600s",
    );
  });
});

describe("applySubstrateSettings descriptions", () => {
  test("gives both upgrades the description reconcile computes when their values are the configured ones, so the next platform up sees no drift", async () => {
    const deps = apply();

    await applySubstrateSettings(deps, closedOff);

    const [substrate, service] = deps.repository.catalog.components;
    expect(helmDescriptions(deps)).toEqual([
      desiredFingerprint(deps.repository, substrate!, {}),
      desiredFingerprint(deps.repository, service!, {}),
    ]);
  });

  test("gives the opened release a description reconcile does not compute, so the next reconcile re-applies the closed values", async () => {
    const deps = apply();

    await applySubstrateSettings(deps, opened);

    const [substrate] = deps.repository.catalog.components;
    const [substrateDescription] = helmDescriptions(deps);
    expect(substrateDescription).toMatch(/^kore substrate values sha256:/);
    expect(substrateDescription).not.toBe(
      desiredFingerprint(deps.repository, substrate!, {}),
    );
  });

  test("gives the sandbox API release a description reconcile does not compute when the sandbox API is turned on against a configured off", async () => {
    const deps = apply({ configured: closedOff });

    await applySubstrateSettings(deps, { ...closedOff, sandboxApi: true });

    const [substrate, service] = deps.repository.catalog.components;
    const [substrateDescription, serviceDescription] = helmDescriptions(deps);
    expect(substrateDescription).toBe(
      desiredFingerprint(deps.repository, substrate!, {}),
    );
    expect(serviceDescription).not.toBe(
      desiredFingerprint(deps.repository, service!, {}),
    );
  });

  test("keeps the desired description for the sandbox API release when the sandbox API is off, even against a configured on, so the next reconcile never turns it on", async () => {
    const deps = apply({ configured: { ...closedOff, sandboxApi: true } });

    await applySubstrateSettings(deps, closedOff);

    const [, service] = deps.repository.catalog.components;
    const [, serviceDescription] = helmDescriptions(deps);
    expect(serviceDescription).toBe(
      desiredFingerprint(deps.repository, service!, {}),
    );
  });
});

describe("applySubstrateSettings when the close fails", () => {
  test("a failed close of kore-agent-substrate names the error, leaves the closed values written, and changes no sandbox API", async () => {
    const deps = apply({ configured: closedOff });
    deps.runner.run.mockRejectedValueOnce(new Error("helm timed out"));

    await expect(applySubstrateSettings(deps, closedOff)).rejects.toThrow(
      "helm timed out",
    );
    expect(
      JSON.parse(
        deps.files.written.get("/repo/.kore/tmp/substrate-release.json")!,
      ),
    ).toEqual({
      store: { substrateWrites: false },
      apiServer: { bootstrapOwners: ["kore-no-bootstrap-owner"] },
    });
    expect(
      deps.files.written.has("/repo/.kore/tmp/substrate-sandbox-api.json"),
    ).toBe(false);
  });

  test("no upgrade of the two substrate releases carries --rollback-on-failure, so a failed one cannot return to the opened revision", async () => {
    const deps = apply();

    await applySubstrateSettings(deps, opened);

    const helmArgs = deps.runner.run.mock.calls
      .filter(([command]) => command === "helm")
      .map(([, args]) => args as string[]);
    expect(helmArgs).toHaveLength(2);
    for (const args of helmArgs) {
      expect(args).not.toContain("--rollback-on-failure");
    }
  });
});

describe("applySubstrateSettings values and refusals", () => {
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
    expect(
      deps.runner.run.mock.calls.filter(([command]) => command === "helm"),
    ).toHaveLength(1);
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
