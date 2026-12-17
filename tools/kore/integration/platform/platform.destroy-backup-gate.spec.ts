import { loadRepository } from "../../src/config/index.js";
import { withDriftListingMappingsOff } from "../../src/testing/index.js";
import { runningK3dCluster } from "../../src/testing/index.js";
import { expect, test, vi } from "vitest";
import { platformDestroy } from "../../src/platform/index.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { Runner } from "../../src/runtime/index.js";

type Call = { command: string; args: readonly string[] };

function messageOf(error: unknown): string {
  if (!(error instanceof Error)) {
    throw new TypeError(`expected an Error, got ${String(error)}`);
  }
  return error.message;
}

async function repositoryWithBackups(databaseBackups: boolean) {
  const base = withDriftListingMappingsOff(await loadRepository("local"));
  return {
    ...base,
    backupFacts: {
      targetKind: "interim" as const,
      services: { app: { hasData: true, backedUpDatabases: ["app"] } },
    },
    environment: {
      ...base.environment,
      features: {
        ...base.environment.features,
        "database-backups": databaseBackups,
      },
    },
  };
}

function destroyRunner(retained: readonly string[]): {
  runner: Runner;
  calls: Call[];
} {
  const calls: Call[] = [];
  const runner: Runner = {
    async run(command, args) {
      calls.push({ command, args });
      if (command === "k3d" && args[1] === "list") {
        return { stdout: runningK3dCluster, stderr: "", code: 0 };
      }
      if (
        command === "kubectl" &&
        args.includes("cluster.postgresql.cnpg.io")
      ) {
        const items = retained.map((name) => ({ metadata: { name } }));
        return {
          stdout: JSON.stringify({ items }),
          stderr: "",
          code: 0,
        };
      }
      const name = args.includes("jsonpath={.metadata.name}");
      return { stdout: name ? "kube-system" : "", stderr: "", code: 0 };
    },
  };
  return { runner, calls };
}

function removedCluster(calls: readonly Call[]): boolean {
  return calls.some(
    ({ command, args }) =>
      command === "k3d" && args[0] === "cluster" && args[1] === "delete",
  );
}

function deletesAnything(calls: readonly Call[]): boolean {
  return calls.some(({ args }) =>
    args.some((arg) => /delete|DeleteObject|rm$/i.test(arg)),
  );
}

function urlOf(input: string | URL | Request): string {
  if (typeof input === "string") {
    return input;
  }
  return input instanceof URL ? input.href : input.url;
}

async function withIsolatedHome(run: () => Promise<void>): Promise<void> {
  const home = await mkdtemp(join(tmpdir(), "kore-destroy-gate-home-"));
  const previousHome = process.env["HOME"];
  process.env["HOME"] = home;
  try {
    await run();
  } finally {
    if (previousHome === undefined) {
      delete process.env["HOME"];
    } else {
      process.env["HOME"] = previousHome;
    }
    await rm(home, { recursive: true, force: true });
  }
}

test("with database-backups on, a destroy is refused before any removal, naming each database without a restorable backup and the fix", async () => {
  await withIsolatedHome(async () => {
    const repository = await repositoryWithBackups(true);
    const { runner, calls } = destroyRunner([
      "app",
      "canary-db",
      "keycloak-db",
    ]);

    const error = await platformDestroy(
      repository,
      runner,
      { yes: true, purgeData: false },
      { listProcesses: async () => [] },
    ).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ name: "DestroyBackupRefusedError" });
    const message = messageOf(error);
    expect(message).toContain(
      "app, canary-db, keycloak-db have no restorable backup",
    );
    expect(message).toContain("app: the freshness and drill records of app");
    expect(message).toContain(
      "canary-db: the freshness and drill records of canary-db",
    );
    expect(message).toContain(
      "keycloak-db: the freshness and drill records of keycloak-db",
    );
    expect(message).toContain("--purge-data");
    expect(message).toContain(
      "Keep the environment, and repeat the destroy once the reason given for each database no longer holds",
    );
    expect(message).toContain("Nothing was removed");
    expect(removedCluster(calls)).toBe(false);
  });
});

test("with database-backups on and --purge-data, the destroy refuses with nothing removed while the on-demand backup that takes the final backup is not built", async () => {
  await withIsolatedHome(async () => {
    const repository = await repositoryWithBackups(true);
    const { runner, calls } = destroyRunner([
      "app",
      "canary-db",
      "keycloak-db",
    ]);

    const error = await platformDestroy(
      repository,
      runner,
      { yes: true, purgeData: true },
      { listProcesses: async () => [] },
    ).catch((caught: unknown) => caught);

    expect(error).toMatchObject({ name: "DestroyBackupRefusedError" });
    const message = messageOf(error);
    expect(message).toContain(
      "the on-demand backup (kore data backup) is not built yet",
    );
    expect(message).toContain("Nothing was removed");
    expect(removedCluster(calls)).toBe(false);
  });
});

test("with database-backups off, the destroy removes the cluster as before, reading no retained database and asking no guard", async () => {
  await withIsolatedHome(async () => {
    const repository = await repositoryWithBackups(false);
    const { runner, calls } = destroyRunner(["app"]);

    await platformDestroy(
      repository,
      runner,
      { yes: true, purgeData: false },
      { listProcesses: async () => [] },
    );

    expect(removedCluster(calls)).toBe(true);
    expect(
      calls.some(({ args }) => args.includes("cluster.postgresql.cnpg.io")),
    ).toBe(false);
  });
});

test("a refused destroy, with or without --purge-data, deletes nothing in the backup target and sends no HTTP DELETE", async () => {
  await withIsolatedHome(async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const outcomes: Call[][] = [];
      for (const [databaseBackups, purgeData] of [
        [true, false],
        [true, true],
      ] as const) {
        const repository = await repositoryWithBackups(databaseBackups);
        const { runner, calls } = destroyRunner([
          "app",
          "canary-db",
          "keycloak-db",
        ]);
        await expect(
          platformDestroy(
            repository,
            runner,
            { yes: true, purgeData },
            { listProcesses: async () => [] },
          ),
        ).rejects.toMatchObject({ name: "DestroyBackupRefusedError" });
        outcomes.push(calls);
      }

      for (const calls of outcomes) {
        expect(deletesAnything(calls)).toBe(false);
      }
      for (const [input, init] of fetchSpy.mock.calls) {
        expect(init?.method).not.toBe("DELETE");
        expect(urlOf(input)).not.toContain("delete");
      }
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
