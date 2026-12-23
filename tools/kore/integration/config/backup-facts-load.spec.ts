import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { loadUnprotectedDatabases } from "../../src/config/index.js";
import { loadBackupFacts } from "../../src/testing/index.js";

type Environment = Parameters<typeof loadBackupFacts>[1];

const made: string[] = [];

afterEach(async () => {
  for (const dir of made.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

function service(spec: Record<string, unknown>): string {
  return JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name: "leads" },
    spec: {
      organization: "platform",
      environments: ["vps"],
      components: { frontend: {} },
      ...spec,
    },
  });
}

async function repository(files?: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "kore-backup-facts-"));
  made.push(root);
  if (files !== undefined) {
    const services = join(root, "infra/environments/vps/services");
    await mkdir(services, { recursive: true });
    for (const [name, text] of Object.entries(files)) {
      await writeFile(join(services, name), text);
    }
  }
  return root;
}

function environment(on: boolean, kind?: "interim" | "off-host"): Environment {
  return {
    name: "vps",
    features: { "database-backups": on },
    ...(kind === undefined ? {} : { backup: { target: { kind } } }),
  } as unknown as Environment;
}

test("the facts name each service's has-data answer from its own spec file, in the overlay's target kind, skipping release files and dot files", async () => {
  const root = await repository({
    "leads.json": service({
      databases: [
        { name: "leads-db", backup: true, retentionPolicy: "Retain" },
      ],
    }),
    "shop.json": service({ databases: [], secrets: [] }),
    "leads.release.json": "{}",
    ".keep": "",
  });
  expect(await loadBackupFacts(root, environment(true, "interim"))).toEqual({
    targetKind: "interim",
    services: {
      leads: { hasData: true, backedUpDatabases: ["leads-db"] },
      shop: { hasData: false, backedUpDatabases: [] },
    },
  });
});

test("a service that declares a secret name has data, even with no database", async () => {
  const root = await repository({
    "api.json": service({ secrets: ["leads-api-key"] }),
  });
  expect(await loadBackupFacts(root, environment(true, "off-host"))).toEqual({
    targetKind: "off-host",
    services: { api: { hasData: true, backedUpDatabases: [] } },
  });
});

test("a spec file that is not JSON, or whose spec is not an object, is published as having data, so the gate fails closed", async () => {
  const root = await repository({
    "broken.json": "{ not json",
    "odd.json": JSON.stringify({ spec: "oops" }),
  });
  expect(await loadBackupFacts(root, environment(true, "interim"))).toEqual({
    targetKind: "interim",
    services: { broken: { hasData: true }, odd: { hasData: true } },
  });
});

test("a missing services directory is an environment with no services, not an error", async () => {
  const root = await repository();
  expect(await loadBackupFacts(root, environment(true, "interim"))).toEqual({
    targetKind: "interim",
    services: {},
  });
});

test("with database-backups off, or no backup target declared, no facts are loaded", async () => {
  const root = await repository();
  expect(await loadBackupFacts(root, environment(false, "interim"))).toBe(
    undefined,
  );
  expect(await loadBackupFacts(root, environment(true))).toBe(undefined);
});

async function registrations(
  root: string,
  files: Record<string, string>,
): Promise<void> {
  const directory = join(root, "infra/services");
  await mkdir(directory, { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(directory, name), text);
  }
}

function registration(options: {
  backup: boolean;
  environments?: string[];
}): string {
  const environments = options.environments ?? ["vps"];
  return [
    "apiVersion: platform.kore.dev/v1alpha1",
    "kind: Service",
    "metadata:",
    "  name: undercurrent",
    "spec:",
    "  organization: canary",
    `  environments: [${environments.map((name) => JSON.stringify(name)).join(", ")}]`,
    "  components:",
    "    frontend: {}",
    "  databases:",
    "    - name: undercurrent-db",
    "      version: 18",
    "      size: 1Gi",
    "      retentionPolicy: Retain",
    `      backup: ${options.backup}`,
    "",
  ].join("\n");
}

test("the backup facts hold, and the unprotected list names, the database of an infra/services record that the environment delivers", async () => {
  const root = await repository({ "undercurrent.release.json": "{}" });
  await registrations(root, {
    "undercurrent.yaml": registration({ backup: true }),
  });
  expect(await loadBackupFacts(root, environment(true, "interim"))).toEqual({
    targetKind: "interim",
    services: {
      undercurrent: {
        hasData: true,
        backedUpDatabases: ["undercurrent-db"],
      },
    },
  });

  await registrations(root, {
    "undercurrent.yaml": registration({ backup: false }),
  });
  expect(
    await loadUnprotectedDatabases(root, environment(true, "interim")),
  ).toEqual(["undercurrent-db"]);
});

test("a record in infra/services that names only other environments is not delivered here, so its databases are not in the facts", async () => {
  const root = await repository({});
  await registrations(root, {
    "undercurrent.yaml": registration({
      backup: true,
      environments: ["nonprod"],
    }),
  });
  expect(await loadBackupFacts(root, environment(true, "interim"))).toEqual({
    targetKind: "interim",
    services: {},
  });
});

test("the environment's own record of a service replaces its infra/services record, so the facts and the unprotected list hold the environment's database and not the registration's", async () => {
  const root = await repository({
    "undercurrent.json": service({
      databases: [{ name: "env-db", backup: true, retentionPolicy: "Retain" }],
    }),
  });
  await registrations(root, {
    "undercurrent.yaml": registration({ backup: false }),
  });
  expect(await loadBackupFacts(root, environment(true, "interim"))).toEqual({
    targetKind: "interim",
    services: {
      undercurrent: { hasData: true, backedUpDatabases: ["env-db"] },
    },
  });
  expect(
    await loadUnprotectedDatabases(root, environment(true, "interim")),
  ).toEqual([]);

  await writeFile(
    join(root, "infra/environments/vps/services/undercurrent.json"),
    service({
      databases: [{ name: "env-db", backup: false, retentionPolicy: "Retain" }],
    }),
  );
  await registrations(root, {
    "undercurrent.yaml": registration({ backup: true }),
  });
  expect(
    await loadUnprotectedDatabases(root, environment(true, "interim")),
  ).toEqual(["env-db"]);
});
