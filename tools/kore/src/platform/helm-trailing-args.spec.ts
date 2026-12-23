import { beforeEach, expect, test, vi } from "vitest";
import {
  alertEmailHelmArgs,
  alertForwardingHelmArgs,
  applicationImageArgs,
  dashboardSidecarHelmArgs,
  featureEnabled,
  keycloakOperatorProbeHelmArgs,
  prometheusPortalHelmArgs,
  probeAlertHelmArgs,
  probeTargetHelmArgs,
  registeredServiceHelmArgs,
  suborgDeliveryArgs,
  type Component,
  type Repository,
  type ServiceRecord,
} from "../config/index.js";
import { backupFactsHelmArgs } from "./backup-facts-values.js";
import { canaryProberHelmArgs } from "./canary-prober-values.js";
import { goldenPathArgs } from "./golden-path-args.js";
import { trailingArgs } from "./helm-trailing-args.js";
import { platformChartArgs } from "./platform-chart-args.js";

vi.mock("../config/index.js", () => ({
  alertEmailHelmArgs: vi.fn(),
  alertForwardingHelmArgs: vi.fn(),
  applicationImageArgs: vi.fn(),
  dashboardSidecarHelmArgs: vi.fn(),
  featureEnabled: vi.fn(),
  keycloakOperatorProbeHelmArgs: vi.fn(),
  prometheusPortalHelmArgs: vi.fn(),
  registeredServiceHelmArgs: vi.fn(),
  probeAlertHelmArgs: vi.fn(() => []),
  probeTargetHelmArgs: vi.fn(() => []),
  suborgDeliveryArgs: vi.fn(),
}));
vi.mock("./backup-facts-values.js", () => ({ backupFactsHelmArgs: vi.fn() }));
vi.mock("./canary-prober-values.js", () => ({ canaryProberHelmArgs: vi.fn() }));
vi.mock("./golden-path-args.js", () => ({ goldenPathArgs: vi.fn() }));
vi.mock("./platform-chart-args.js", () => ({ platformChartArgs: vi.fn() }));

const component = { name: "kore-platform-apis" } as Component;
const repository = {
  environment: "vps",
  suborgs: ["acme"],
  serviceRecords: [{ name: "checkout", organization: "platform" }],
} as unknown as Repository;

function markers(): void {
  vi.mocked(goldenPathArgs).mockReturnValue(["golden"]);
  vi.mocked(platformChartArgs).mockReturnValue(["platform"]);
  vi.mocked(suborgDeliveryArgs).mockReturnValue(["suborg"]);
  vi.mocked(applicationImageArgs).mockReturnValue(["images"]);
  vi.mocked(alertEmailHelmArgs).mockReturnValue(["alert-email"]);
  vi.mocked(alertForwardingHelmArgs).mockReturnValue(["alert-forwarding"]);
  vi.mocked(registeredServiceHelmArgs).mockReturnValue(["registered"]);
  vi.mocked(probeAlertHelmArgs).mockReturnValue(["probe-alert"]);
  vi.mocked(backupFactsHelmArgs).mockReturnValue(["backup"]);
  vi.mocked(canaryProberHelmArgs).mockReturnValue(["canary-prober"]);
  vi.mocked(dashboardSidecarHelmArgs).mockReturnValue(["dashboard"]);
  vi.mocked(prometheusPortalHelmArgs).mockReturnValue(["prometheus"]);
  vi.mocked(keycloakOperatorProbeHelmArgs).mockReturnValue(["keycloak"]);
}

test("a component's trailing arguments are appended in order: golden-path, platform, suborg, image policy, alert, registered Service, probe alert, backup, canary prober, dashboard, Prometheus, then keycloak", () => {
  markers();
  expect(trailingArgs(repository, component)).toStrictEqual([
    "golden",
    "platform",
    "suborg",
    "images",
    "alert-email",
    "alert-forwarding",
    "registered",
    "probe-alert",
    "backup",
    "canary-prober",
    "dashboard",
    "prometheus",
    "keycloak",
  ]);
});

test("the platform arguments are given the repository and the component, and the registered Services default to none", () => {
  markers();
  const bare = { environment: "vps" } as unknown as Repository;
  trailingArgs(bare, component);
  expect(vi.mocked(platformChartArgs).mock.calls).toStrictEqual([
    [bare, component],
  ]);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    ["vps", "kore-platform-apis", []],
  ]);
});

test("the probe alert arguments are given the environment, the component name and the delivered Services", () => {
  markers();
  trailingArgs(repository, component);
  expect(vi.mocked(probeAlertHelmArgs).mock.calls).toStrictEqual([
    [
      repository.environment,
      "kore-platform-apis",
      [{ name: "checkout", organization: "platform" }],
    ],
  ]);
});

test("the image policy and suborg delivery arguments are given the repository and the component name", () => {
  markers();
  trailingArgs(repository, component);
  expect(vi.mocked(applicationImageArgs).mock.calls).toStrictEqual([
    [repository, "kore-platform-apis"],
  ]);
  expect(vi.mocked(suborgDeliveryArgs).mock.calls).toStrictEqual([
    [repository, "kore-platform-apis"],
  ]);
});

test("the canary prober arguments are given the repository and the component", () => {
  markers();
  vi.mocked(canaryProberHelmArgs).mockClear();
  trailingArgs(repository, component);
  expect(vi.mocked(canaryProberHelmArgs).mock.calls).toStrictEqual([
    [repository, component],
  ]);
});

function withUndercurrentFlag(
  on: boolean,
  names: string[],
  features: Record<string, boolean> = {},
): Repository {
  return {
    root: "/repo",
    versions: { tools: {}, kubernetes: "1.34", components: {}, images: {} },
    seeds: { seeds: [] },
    readiness: { version: 1, requirements: [] },
    approved: { images: [] },
    catalog: { components: [] },
    flags: { flags: [] },
    environment: {
      name: "local",
      provider: "k3d",
      kubeContext: "k3d-kore-local",
      registry: { address: "localhost:5000" },
      platform: { domain: "kore.internal", organizationId: "kore" },
      secrets: { storeName: "openbao", sourceNamespace: "secrets" },
      telemetry: { otlpEndpoint: "http://otel.kore.internal:4317" },
      features: { "undercurrent-delivery": on, ...features },
    },
    suborgs: [],
    serviceRecords: names.map((name) => ({ name, organization: "platform" })),
  };
}

test("with undercurrent-delivery off, the observability chart is handed no undercurrent name, so the held Service record gets no dashboard", () => {
  markers();
  const repo = withUndercurrentFlag(false, ["checkout", "undercurrent"]);
  trailingArgs(repo, component);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", ["checkout"]],
  ]);
});

test("with undercurrent-delivery on, the observability chart keeps the undercurrent name with the others", () => {
  markers();
  const repo = withUndercurrentFlag(true, ["checkout", "undercurrent"]);
  trailingArgs(repo, component);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", ["checkout", "undercurrent"]],
  ]);
});

test("with lanes-delivery off, the dashboard, the probe target and the probe alert get no lanes record, so the held Service record gets none of them", () => {
  markers();
  const repo = withUndercurrentFlag(true, ["checkout", "lanes"], {
    "lanes-delivery": false,
  });
  trailingArgs(repo, component);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", ["checkout"]],
  ]);
  const checkout = { name: "checkout", organization: "platform" };
  expect(vi.mocked(probeTargetHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", [checkout]],
  ]);
  expect(vi.mocked(probeAlertHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", [checkout]],
  ]);
});

test("with lanes-delivery on, the lanes record keeps its dashboard and its probe target", () => {
  markers();
  const repo = withUndercurrentFlag(true, ["checkout", "lanes"], {
    "lanes-delivery": true,
  });
  trailingArgs(repo, component);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", ["checkout", "lanes"]],
  ]);
  const checkout = { name: "checkout", organization: "platform" };
  const lanes = { name: "lanes", organization: "platform" };
  expect(vi.mocked(probeTargetHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", [checkout, lanes]],
  ]);
  expect(vi.mocked(probeAlertHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", [checkout, lanes]],
  ]);
});

function withServices(environment: string, records: ServiceRecord[]) {
  const repo = withUndercurrentFlag(true, []);
  return {
    ...repo,
    environment: { ...repo.environment, name: environment },
    serviceRecords: records,
  } as Repository;
}

const deliveryProbe: ServiceRecord = {
  name: "delivery-probe",
  organization: "platform",
  environments: ["local"],
};
const goldenPathExample: ServiceRecord = {
  name: "golden-path-example",
  organization: "platform",
  environments: ["local"],
};
const shop: ServiceRecord = {
  name: "shop",
  organization: "platform",
  environments: ["local", "prod"],
};
const blog: ServiceRecord = { name: "blog", organization: "platform" };
const records = [deliveryProbe, goldenPathExample, shop, blog];

function flagsOn(...names: string[]): void {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    names.includes(flag),
  );
}

beforeEach(() => {
  flagsOn();
});

test("with app-env-record-filter and observability-record-filter both on, the observability chart in prod is handed no Service that names only local, and keeps one that names prod or has no environments list", () => {
  markers();
  flagsOn("app-env-record-filter", "observability-record-filter");
  const repo = withServices("prod", records);
  trailingArgs(repo, component);
  expect(vi.mocked(featureEnabled)).toHaveBeenCalledWith(
    repo.environment,
    "app-env-record-filter",
  );
  expect(vi.mocked(featureEnabled)).toHaveBeenCalledWith(
    repo.environment,
    "observability-record-filter",
  );
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", ["shop", "blog"]],
  ]);
});

test("with both record filters on, the probe alert and probe target arguments in prod are given neither delivery-probe nor golden-path-example", () => {
  markers();
  flagsOn("app-env-record-filter", "observability-record-filter");
  const repo = withServices("prod", records);
  trailingArgs(repo, component);
  expect(vi.mocked(probeAlertHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", [shop, blog]],
  ]);
  expect(vi.mocked(probeTargetHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", [shop, blog]],
  ]);
});

test("with both record filters on, a Service that names only local stays in the local environment", () => {
  markers();
  flagsOn("app-env-record-filter", "observability-record-filter");
  const repo = withServices("local", records);
  trailingArgs(repo, component);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    [
      repo.environment,
      "kore-platform-apis",
      ["delivery-probe", "golden-path-example", "shop", "blog"],
    ],
  ]);
});

test("with observability-record-filter off, the output is the old output: every delivered Service reaches the observability chart in prod, including one that names only local", () => {
  markers();
  flagsOn("app-env-record-filter");
  const repo = withServices("prod", records);
  trailingArgs(repo, component);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    [
      repo.environment,
      "kore-platform-apis",
      ["delivery-probe", "golden-path-example", "shop", "blog"],
    ],
  ]);
  expect(vi.mocked(probeAlertHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", records],
  ]);
});

test("with app-env-record-filter off, the filter does not run even when observability-record-filter is on", () => {
  markers();
  flagsOn("observability-record-filter");
  const repo = withServices("prod", records);
  trailingArgs(repo, component);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    [
      repo.environment,
      "kore-platform-apis",
      ["delivery-probe", "golden-path-example", "shop", "blog"],
    ],
  ]);
});
