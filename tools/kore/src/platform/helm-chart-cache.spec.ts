import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { helmTemplateArgs, helmUpgradeArgs } from "./helm.js";
import { configAnswers } from "./helm-support.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js", () => ({
  absolute: vi.fn(),
  alertEmailHelmArgs: vi.fn(),
  alertForwardingHelmArgs: vi.fn(),
  componentValues: vi.fn(),
  componentVersion: vi.fn(),
  dashboardSidecarHelmArgs: vi.fn(),
  prometheusPortalHelmArgs: vi.fn(),
  keycloakOperatorProbeHelmArgs: vi.fn(),
  expandVersions: vi.fn(),
  featureHelmArgs: vi.fn(),
  gatewayClassName: vi.fn(),
  noMatchPolicy: vi.fn(),
  platformHelmArgs: vi.fn(),
  suborgDeliveryArgs: vi.fn(),
  applicationImageArgs: vi.fn(),
  registryConsumers: ["oci-registry", "kore-image-policy"],
  registeredServiceHelmArgs: vi.fn(),
  probeAlertHelmArgs: vi.fn(() => []),
  probeTargetHelmArgs: vi.fn(() => []),
  registryHelmArgs: vi.fn(),
}));
vi.mock("./patches.js");

const repository = fakeRepository();
let cache: string;

beforeEach(() => {
  configAnswers();
  cache = mkdtempSync(join(tmpdir(), "chart-cache-"));
  vi.stubEnv("KORE_CHART_CACHE", cache);
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(cache, { recursive: true });
});

test("with a chart cache the template of an OCI chart reads the cached archive and names no registry", () => {
  writeFileSync(join(cache, "charts-1.2.3.tgz"), "");
  expect(helmTemplateArgs(repository, fakeComponent())).toEqual([
    "template",
    "reference",
    join(cache, "charts-1.2.3.tgz"),
    "--namespace",
    "reference",
    "--include-crds",
    "--version",
    "1.2.3",
  ]);
});

test("with a chart cache the upgrade of an OCI chart still reads the registry", () => {
  expect(helmUpgradeArgs(repository, fakeComponent())[3]).toBe(
    "oci://registry.example/charts",
  );
});

test("with a chart cache the template of an OCI chart that the cache lacks fails and names the chart and the command that fills the cache", () => {
  expect(() => helmTemplateArgs(repository, fakeComponent())).toThrow(
    `The chart cache ${cache} has no reference 1.2.3 at ${join(cache, "charts-1.2.3.tgz")}. Run \`npm --prefix tools/kore run charts:pull -- ${cache}\` to fill it, or unset KORE_CHART_CACHE to render from the registry.`,
  );
});

test("with a chart cache the template of a local chart is unchanged", () => {
  const local = fakeComponent({ kind: "local-chart", chart: "charts/x" });
  expect(helmTemplateArgs(repository, local).slice(0, 3)).toEqual([
    "template",
    "reference",
    "charts/x",
  ]);
});

test("without a chart cache the template of an OCI chart reads the registry", () => {
  vi.unstubAllEnvs();
  vi.stubEnv("KORE_CHART_CACHE", "");
  expect(helmTemplateArgs(repository, fakeComponent())[2]).toBe(
    "oci://registry.example/charts",
  );
});
