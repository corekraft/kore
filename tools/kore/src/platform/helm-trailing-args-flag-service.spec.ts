import { beforeEach, expect, test, vi } from "vitest";
import {
  registeredServiceHelmArgs,
  probeAlertHelmArgs,
  probeTargetHelmArgs,
  type Component,
  type Repository,
} from "../config/index.js";
import { trailingArgs } from "./helm-trailing-args.js";

vi.mock("../config/index.js", () => ({
  alertEmailHelmArgs: vi.fn(() => []),
  alertForwardingHelmArgs: vi.fn(() => []),
  applicationImageArgs: vi.fn(() => []),
  backupAlertDataSourceHelmArgs: vi.fn(() => []),
  dashboardSidecarHelmArgs: vi.fn(() => []),
  featureEnabled: vi.fn(() => false),
  keycloakOperatorProbeHelmArgs: vi.fn(() => []),
  prometheusPortalHelmArgs: vi.fn(() => []),
  registeredServiceHelmArgs: vi.fn(() => []),
  probeAlertHelmArgs: vi.fn(() => []),
  probeTargetHelmArgs: vi.fn(() => []),
  suborgDeliveryArgs: vi.fn(() => []),
}));
vi.mock("./backup-facts-values.js", () => ({
  backupFactsHelmArgs: vi.fn(() => []),
}));
vi.mock("./canary-prober-values.js", () => ({
  canaryProberHelmArgs: vi.fn(() => []),
}));
vi.mock("./golden-path-args.js", () => ({ goldenPathArgs: vi.fn(() => []) }));
vi.mock("./platform-chart-args.js", () => ({
  platformChartArgs: vi.fn(() => []),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const component = { name: "kore-platform-apis" } as Component;
const checkout = { name: "checkout", organization: "platform" };
const flagService = { name: "flag-service", organization: "platform" };

function repositoryWithFlagService(
  environment: string,
  flagOn: boolean,
): Repository {
  return {
    root: "/repo",
    environment: { name: environment, features: { "flag-service": flagOn } },
    suborgs: [],
    serviceRecords: [checkout, flagService],
  } as unknown as Repository;
}

test.each(["local", "vps"])(
  "with flag-service off in %s, the observability chart is handed no flag-service name, so the held record gets no dashboard, probe or alert",
  (environment) => {
    const repo = repositoryWithFlagService(environment, false);
    trailingArgs(repo, component);
    expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
      [repo.environment, "kore-platform-apis", ["checkout"]],
    ]);
    expect(vi.mocked(probeTargetHelmArgs).mock.calls).toStrictEqual([
      [repo.environment, "kore-platform-apis", [checkout]],
    ]);
    expect(vi.mocked(probeAlertHelmArgs).mock.calls).toStrictEqual([
      [repo.environment, "kore-platform-apis", [checkout]],
    ]);
  },
);

test("with flag-service on, the observability chart keeps the flag-service name with the others", () => {
  const repo = repositoryWithFlagService("local", true);
  trailingArgs(repo, component);
  expect(vi.mocked(registeredServiceHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", ["checkout", "flag-service"]],
  ]);
  expect(vi.mocked(probeTargetHelmArgs).mock.calls).toStrictEqual([
    [repo.environment, "kore-platform-apis", [checkout, flagService]],
  ]);
});
