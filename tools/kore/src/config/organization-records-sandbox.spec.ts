import { readdir, readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  checkOrganizationRecords,
  suborgNames,
} from "./organization-records.js";
import { featureEnabled } from "./features.js";
import { suborgInternalZoneErrors } from "./internal-zone.js";
import { platformClaimErrors } from "./platform-claims.js";
import { platformPlan } from "./platform-domain.js";
import {
  reservedNameErrors,
  reservedSuborgNames,
  suborgDefaultZone,
} from "./suborg-names.js";
import type { Environment } from "./types.js";

vi.mock("node:fs/promises");
vi.mock("./features.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./features.js")>();
  return {
    acmeDns01Flag: actual.acmeDns01Flag,
    featureEnabled: vi.fn(),
  };
});
vi.mock("./internal-zone.js");
vi.mock("./platform-claims.js");
vi.mock("./platform-domain.js");
vi.mock("./suborg-names.js");

const root = "/repo";
const dir = `${root}/infra/environments/local/organizations`;
const environment: Environment = {
  name: "local",
  provider: "k3d",
  kubeContext: "k3d-kore-local",
  registry: { address: "registry.example.com" },
  platform: { domain: "example.com", organizationId: "platform" },
  secrets: { storeName: "kore", sourceNamespace: "kore-system" },
  telemetry: { otlpEndpoint: "http://otel.example.com:4318" },
};
const catalogNamespaces = ["argocd", "keycloak"];
const listDirectory = vi.mocked<(path: string) => Promise<string[]>>(readdir);

function record(name: string, sandbox?: boolean) {
  return {
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Organization",
    metadata: { name },
    spec: {
      tenant: "platform",
      parent: "platform",
      quota: {
        requests: { cpu: "2", memory: "4Gi" },
        pods: 10,
        storage: "20Gi",
      },
      ...(sandbox === undefined ? {} : { sandbox }),
    },
  };
}

const pathKey = (path: unknown): string =>
  typeof path === "string" ? path : "";

function directory(records: Record<string, string>): void {
  listDirectory.mockResolvedValue(Object.keys(records));
  vi.mocked(readFile).mockImplementation(
    async (path) => records[pathKey(path).slice(dir.length + 1)] ?? "",
  );
}

const acmeOn: Environment = {
  ...environment,
  features: { "acme-dns01": true },
};

function names(env: Environment = environment): Promise<string[]> {
  return suborgNames({ root, environment: env, catalogNamespaces });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(platformClaimErrors).mockReturnValue([]);
  vi.mocked(suborgInternalZoneErrors).mockReturnValue([]);
  vi.mocked(reservedNameErrors).mockReturnValue([]);
  vi.mocked(reservedSuborgNames).mockReturnValue(new Set());
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "org-1",
  });
  vi.mocked(suborgDefaultZone).mockReturnValue("api.kore.internal");
});

test("with acme-dns01 on, a sandbox suborg is left out of the suborg names, so no ACME wildcard is planned for it, and a non-sandbox suborg keeps its name", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  directory({
    "api.json": JSON.stringify(record("api")),
    "trial.json": JSON.stringify(record("trial", true)),
  });
  expect(await names(acmeOn)).toEqual(["api"]);
});

test("with acme-dns01 off, a sandbox suborg keeps its name, so the suborg names match main", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  directory({
    "api.json": JSON.stringify(record("api")),
    "trial.json": JSON.stringify(record("trial", true)),
  });
  expect(await names()).toEqual(["api", "trial"]);
});

test("a suborg whose record sets spec.sandbox to false is not a sandbox and keeps its name with acme-dns01 on", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  directory({
    "api.json": JSON.stringify(record("api", false)),
    "team-b.json": JSON.stringify(record("team-b")),
  });
  expect(await names(acmeOn)).toEqual(["api", "team-b"]);
});

test("a sandbox suborg is still reported as an organization by the record check, so its record is still checked", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(suborgDefaultZone).mockReturnValue("trial.kore.internal");
  directory({ "trial.json": JSON.stringify(record("trial", true)) });
  expect(
    await checkOrganizationRecords({
      root,
      environment: acmeOn,
      catalogNamespaces,
    }),
  ).toEqual({
    errors: [],
    organizations: [{ name: "trial", zone: "trial.kore.internal" }],
  });
  expect(await names(acmeOn)).toEqual([]);
});
