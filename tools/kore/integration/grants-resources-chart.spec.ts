import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { parseAllDocuments } from "yaml";
import { loadRepository } from "../src/config/index.js";
import { ProcessRunner } from "../src/runtime/index.js";

type Manifest = {
  kind?: string;
  metadata?: { name?: string };
  spec?: Record<string, unknown>;
};

type WorkloadManifest = {
  kind?: string;
  spec?: {
    template?: {
      spec?: {
        containers?: { startupProbe?: unknown }[];
      };
    };
  };
};

async function renderedManifests(): Promise<Manifest[]> {
  const repository = await loadRepository("local");
  const { stdout } = await new ProcessRunner().run(
    "helm",
    [
      "template",
      "grants-resources",
      join(repository.root, "apps/grants/charts/resources"),
    ],
    { capture: true },
  );
  return parseAllDocuments(stdout)
    .map((document) => document.toJS())
    .filter(isManifest);
}

function isManifest(value: unknown): value is Manifest {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function postgresqlClaims(): Promise<Manifest[]> {
  return (await renderedManifests()).filter(
    (manifest) => manifest.kind === "PostgreSQLInstance",
  );
}

async function workloadManifests(): Promise<WorkloadManifest[]> {
  const repository = await loadRepository("local");
  const { stdout } = await new ProcessRunner().run(
    "helm",
    [
      "template",
      "grants-workload",
      join(repository.root, "apps/grants/charts/workload"),
    ],
    { capture: true },
  );
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as WorkloadManifest | null)
    .filter((value): value is WorkloadManifest => value !== null);
}

async function grantsDockerfile(): Promise<string> {
  const repository = await loadRepository("local");
  return readFile(join(repository.root, "apps/grants/Dockerfile"), "utf8");
}

test("the grants resources chart renders one PostgreSQLInstance claim, named grants-db", async () => {
  const claims = await postgresqlClaims();

  expect(claims).toHaveLength(1);
  expect(claims[0]?.metadata?.name).toBe("grants-db");
});

test("the grants-db claim writes its connection details to the grants-db-connection Secret", async () => {
  const [claim] = await postgresqlClaims();

  expect(claim?.spec?.connectionSecretName).toBe("grants-db-connection");
});

test("the grants-db claim retains its data, asks for 1Gi of storage and pins PostgreSQL 18", async () => {
  const [claim] = await postgresqlClaims();

  expect(claim?.spec).toMatchObject({
    retentionPolicy: "Retain",
    storageSize: "1Gi",
    compatibilityVersion: 18,
  });
});

test("the grants container gates startup on an HTTPS liveness probe with a 5-second period and 60 failures", async () => {
  const deployment = (await workloadManifests()).find(
    ({ kind }) => kind === "Deployment",
  );
  const container = deployment?.spec?.template?.spec?.containers?.[0];

  expect(container?.startupProbe).toEqual({
    httpGet: {
      path: "/actuator/health/liveness",
      port: "http",
      scheme: "HTTPS",
    },
    failureThreshold: 60,
    periodSeconds: 5,
  });
});

test("the grants resources chart renders no ExternalSecret", async () => {
  const kinds = (await renderedManifests()).map((manifest) => manifest.kind);

  expect(kinds).not.toContain("ExternalSecret");
});

test("the grants Dockerfile has two stages, and each FROM line pins its image by digest", async () => {
  const fromLines = (await grantsDockerfile())
    .split("\n")
    .filter((line) => /^FROM\s/.test(line));

  expect(fromLines).toHaveLength(2);
  for (const line of fromLines) {
    expect(line).toMatch(/@sha256:[0-9a-f]{64}(\s|$)/);
  }
});

test("the grants Dockerfile checks the Gradle archive against its SHA-256 before it unpacks the archive", async () => {
  const source = await grantsDockerfile();

  expect(source).toContain(
    "d8a18a7a841dd5df825d35a685fad6f2d7f12ac0c280e57b67c27b4a520ba228",
  );
  expect(source.indexOf("sha256sum -c")).toBeGreaterThanOrEqual(0);
  expect(source.indexOf("sha256sum -c")).toBeLessThan(source.indexOf("jar xf"));
});

test("the grants Dockerfile runs the unpacked classes as user 1000:1000 on port 8080", async () => {
  const source = await grantsDockerfile();

  expect(source).toContain("USER 1000:1000");
  expect(source).toContain("EXPOSE 8080");
  expect(source).toContain(
    'CMD ["java", "-cp", "/app/classes:/app/libs/*", "dev.kore.grants.ApplicationKt"]',
  );
});
