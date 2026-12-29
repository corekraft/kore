import { beforeEach, expect, test, vi } from "vitest";
import {
  assertChartDelivery,
  helmTemplateArgs,
  helmUpgradeArgs,
} from "./helm.js";
import { helmValuesInput } from "./helm-values-input.js";
import { configAnswers } from "./helm-support.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  absolute: vi.fn(),
  alertEmailHelmArgs: vi.fn(),
  alertForwardingHelmArgs: vi.fn(),
  componentValues: vi.fn(),
  componentVersion: vi.fn(),
  dashboardSidecarHelmArgs: vi.fn(),
  backupAlertDataSourceHelmArgs: vi.fn(),
  prometheusPortalHelmArgs: vi.fn(),
  keycloakOperatorProbeHelmArgs: vi.fn(),
  databaseBackupsDeliveryArgs: vi.fn(() => []),
  sealedSecretDeliveryArgs: vi.fn(() => []),
  databaseRoutesDeliveryArgs: vi.fn(() => []),
  expandVersions: vi.fn(),
  featureHelmArgs: vi.fn(),
  gatewayClassName: vi.fn(),
  noMatchPolicy: vi.fn(),
  platformHelmArgs: vi.fn(),
  suborgDeliveryArgs: vi.fn(),
  applicationImageArgs: vi.fn(),
  registeredServiceHelmArgs: vi.fn(),
  probeAlertHelmArgs: vi.fn(() => []),
  probeTargetHelmArgs: vi.fn(() => []),
  registryConsumers: ["oci-registry", "kore-image-policy"],
  registryHelmArgs: vi.fn(),
}));
vi.mock("./patches.js");

const repository = fakeRepository();

beforeEach(configAnswers);

const delivery = {
  charts: {
    "kore-local-tls": {
      chart: "reg/charts/kore-local-tls",
      digest: "sha256:1",
    },
  },
  namespaces: { "kore-local-tls": "cert" },
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
};

test("kore-config-delivery is given the composed chart values as JSON, so no lock or catalog is read at install", () => {
  const args = helmUpgradeArgs(
    { ...repository, chartDelivery: delivery },
    fakeComponent({ name: "kore-config-delivery" }),
  );
  expect(args.slice(-10)).toEqual([
    "--set-json",
    `charts=${JSON.stringify(delivery.charts)}`,
    "--set-json",
    `namespaces=${JSON.stringify(delivery.namespaces)}`,
    "--set-string",
    "gatewayClassName=istio",
    "--set-string",
    "platformDomain=kore.internal",
    "--set-string",
    "platformHostname=*.platform.kore.internal",
  ]);
});

test("kore-config-delivery takes each release's values-file text on stdin as JSON, so the Applications carry the environment values the Helm path gives", () => {
  const releaseValues = {
    "kore-local-tls": ["gateway:\n  port: 8443\n"],
  };
  const composed = {
    ...repository,
    chartDelivery: { ...delivery, releaseValues },
  };
  const component = fakeComponent({ name: "kore-config-delivery" });
  const args = helmUpgradeArgs(composed, component);
  expect(args.slice(-12)).toEqual([
    "--set-json",
    `charts=${JSON.stringify(delivery.charts)}`,
    "--set-json",
    `namespaces=${JSON.stringify(delivery.namespaces)}`,
    "--set-string",
    "gatewayClassName=istio",
    "--set-string",
    "platformDomain=kore.internal",
    "--set-string",
    "platformHostname=*.platform.kore.internal",
    "--values",
    "-",
  ]);
  expect(helmValuesInput(composed, component)).toBe(
    JSON.stringify({ releaseValues }),
  );
});

test("no helm argument holds the release values, for template or upgrade", () => {
  const releaseValues = {
    "kore-local-tls": [`gateway:\n  port: ${"8".repeat(4000)}\n`],
  };
  const composed = {
    ...repository,
    chartDelivery: { ...delivery, releaseValues },
  };
  const component = fakeComponent({ name: "kore-config-delivery" });
  const template = helmTemplateArgs(composed, component);
  const upgrade = helmUpgradeArgs(composed, component);
  for (const args of [template, upgrade]) {
    expect(args).not.toContainEqual(expect.stringMatching(/^releaseValues=/));
    expect(args.join("\0")).not.toContain(releaseValues["kore-local-tls"]![0]!);
    expect(args.slice(-2)).toEqual(["--values", "-"]);
  }
  expect(JSON.parse(helmValuesInput(composed, component)!)).toEqual({
    releaseValues,
  });
});

test("kore-config-delivery is handed the platform mirror as platformMirror only when the composed values carry one", () => {
  const mirror = "ghcr.io/corekraft/kore/mirror";
  const mirrored = helmUpgradeArgs(
    { ...repository, chartDelivery: { ...delivery, platformMirror: mirror } },
    fakeComponent({ name: "kore-config-delivery" }),
  );
  expect(mirrored.slice(-2)).toEqual([
    "--set-string",
    `platformMirror=${mirror}`,
  ]);
  const unmirrored = helmUpgradeArgs(
    { ...repository, chartDelivery: delivery },
    fakeComponent({ name: "kore-config-delivery" }),
  );
  expect(unmirrored).not.toContainEqual(
    expect.stringMatching(/^platformMirror=/),
  );
});

test("no other component gets delivery values, and kore-config-delivery gets none before they are composed", () => {
  const withValues = { ...repository, chartDelivery: delivery };
  expect(helmUpgradeArgs(withValues, fakeComponent())).not.toContain(
    "--set-json",
  );
  expect(
    helmUpgradeArgs(
      repository,
      fakeComponent({ name: "kore-config-delivery" }),
    ),
  ).not.toContain("--set-json");
});

test("kore-config-delivery without composed values is refused with the flag to pass and where the lock comes from", () => {
  expect(() =>
    assertChartDelivery(
      repository,
      fakeComponent({ name: "kore-config-delivery" }),
    ),
  ).toThrow(
    "kore-config-delivery needs the chart lock: run `kore platform up --platform-chart-lock <platform-charts.lock.json>`, the release asset published with the charts (`kore local up` takes the same flag)",
  );
});

test("kore-config-delivery is handed the release order as JSON only when the composed values carry one, so the Applications render in the platform-up order", () => {
  const releaseOrder = ["opa-authorizer", "kore-local-tls"];
  const ordered = helmUpgradeArgs(
    { ...repository, chartDelivery: { ...delivery, releaseOrder } },
    fakeComponent({ name: "kore-config-delivery" }),
  );
  expect(ordered.slice(-2)).toEqual([
    "--set-json",
    `releaseOrder=${JSON.stringify(releaseOrder)}`,
  ]);
  const unordered = helmUpgradeArgs(
    { ...repository, chartDelivery: delivery },
    fakeComponent({ name: "kore-config-delivery" }),
  );
  expect(unordered).not.toContainEqual(expect.stringMatching(/^releaseOrder=/));
});

test("composed values, or any other component, pass the delivery check", () => {
  const composed = { ...repository, chartDelivery: delivery };
  const release = fakeComponent({ name: "kore-config-delivery" });
  expect(() => assertChartDelivery(composed, release)).not.toThrow();
  expect(() => assertChartDelivery(repository, fakeComponent())).not.toThrow();
});
