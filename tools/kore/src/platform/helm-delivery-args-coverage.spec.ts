import { expect, test, vi } from "vitest";
import type { ChartDeliveryValues } from "../config/index.js";
import { helmUpgradeArgs } from "./helm.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("./helm-trailing-args.js", () => ({ trailingArgs: () => [] }));
vi.mock("./patches.js");

const base: ChartDeliveryValues = {
  charts: {},
  namespaces: {},
  gatewayClassName: "istio",
  platformDomain: "kore.internal",
  platformHostname: "*.platform.kore.internal",
};

const settings: Record<
  keyof ChartDeliveryValues,
  Partial<ChartDeliveryValues>
> = {
  charts: { charts: { argocd: { chart: "r.io/argocd", digest: "sha256:1" } } },
  namespaces: { namespaces: { argocd: "argocd" } },
  gatewayClassName: { gatewayClassName: "agentgateway" },
  platformDomain: { platformDomain: "other.internal" },
  platformHostname: { platformHostname: "*.other.internal" },
  releaseValues: { releaseValues: { argocd: ["values.yaml"] } },
  releaseOrder: { releaseOrder: ["argocd"] },
  databaseRoutes: {
    databaseRoutes: true,
    organizationId: "platform",
    gatewayName: "gateway",
    gatewayNamespace: "gateways",
  },
  serviceClassInstances: { serviceClassInstances: true },
  databaseRoleSplit: { databaseRoleSplit: true },
  databaseBackups: { databaseBackups: true, backupNamespaces: ["kore-backup"] },
  backupNamespaces: { databaseBackups: true, backupNamespaces: ["a", "b"] },
  dynamicDdlCredential: { dynamicDdlCredential: true },
  platformMirror: { platformMirror: "mirror.kore.internal" },
  appliedCommit: {
    appliedCommit: "0123456789abcdef0123456789abcdef01234567",
  },
  inClusterCa: { inClusterCa: true },
  backupRequests: { backupRequests: true },
  backupWatcher: { backupWatcher: true },
  workloadDefaults: { workloadDefaults: true },
  pvcOwnership: { pvcOwnership: true },
  signinTestUserGuard: { signinTestUserGuard: true },
  signinTestUserFlagsNamespace: {
    signinTestUserFlagsNamespace: "undercurrent--nonprod",
  },
  listenerSetHostnameOwnership: { listenerSetHostnameOwnership: true },
  externalGatewayAdmission: { externalGatewayAdmission: true },
  externalGatewayIssuer: { externalGatewayIssuer: "letsencrypt-staging" },
  syncWindow: { syncWindow: true },
  argocdCoreSyncWaves: { argocdCoreSyncWaves: true },
  organizationId: {
    databaseRoutes: true,
    organizationId: "other",
    gatewayName: "gateway",
    gatewayNamespace: "gateways",
  },
  gatewayName: {
    databaseRoutes: true,
    organizationId: "platform",
    gatewayName: "other",
    gatewayNamespace: "gateways",
  },
  gatewayNamespace: {
    databaseRoutes: true,
    organizationId: "platform",
    gatewayName: "gateway",
    gatewayNamespace: "other",
  },
  sealedSecretDelivery: {
    sealedSecretDelivery: { environment: "nonprod", repoURL: "r" },
    sealedSecretNamespaces: ["argocd"],
  },
  sealedSecretNamespaces: {
    sealedSecretDelivery: { environment: "nonprod", repoURL: "r" },
    sealedSecretNamespaces: ["argocd", "kore"],
  },
};

const knownMisses: ReadonlySet<keyof ChartDeliveryValues> = new Set([
  "externalGatewayIssuer",
]);

const argsFor = (values: Partial<ChartDeliveryValues>) =>
  helmUpgradeArgs(
    {
      ...fakeRepository(),
      chartDelivery: { ...base, ...values },
    },
    fakeComponent({
      name: "kore-config-delivery",
      kind: "local-chart",
      version: "local",
      chart: "infra/charts/platform-config-delivery",
    }),
  );

const isValueKey = (key: string): key is keyof ChartDeliveryValues =>
  key in settings;

const keys = Object.keys(settings).filter(isValueKey);

test.each(keys.filter((key) => !knownMisses.has(key)))(
  "setting %s in the platform delivery values changes the helm arguments, so the chart receives it",
  (key) => {
    expect(argsFor(settings[key])).not.toEqual(argsFor({}));
  },
);

test("kore-config-delivery is handed backupRequests only while the delivery values carry it, so the AppProject admits the BackupRequest CRD kind only behind database-backups", () => {
  const args = argsFor(settings.backupRequests!);
  const at = args.indexOf("backupRequests=true");
  expect(at).toBeGreaterThan(0);
  expect(args[at - 1]).toBe("--set");
  expect(argsFor({}).join(" ")).not.toContain("backupRequests");
});

test("kore-config-delivery is handed backupWatcher only while the delivery values carry it", () => {
  const args = argsFor(settings.backupWatcher!);
  const at = args.indexOf("backupWatcher=true");
  expect(at).toBeGreaterThan(0);
  expect(args[at - 1]).toBe("--set");
  expect(argsFor({}).join(" ")).not.toContain("backupWatcher");
});

test("kore-config-delivery is handed the applied commit as appliedCommit only while the delivery values carry one, so the Application's revision parameter is set only behind the flag", () => {
  const args = argsFor(settings.appliedCommit!);
  const at = args.indexOf(
    "appliedCommit=0123456789abcdef0123456789abcdef01234567",
  );
  expect(at).toBeGreaterThan(0);
  expect(args[at - 1]).toBe("--set-string");
  expect(argsFor({}).join(" ")).not.toContain("appliedCommit");
});

test.each([...knownMisses])(
  "%s is a known value with no helm argument, fixed in pull request fix(config): pass the external gateway issuer to the config delivery chart; when it gains one, remove it from the list",
  (key) => {
    expect(argsFor(settings[key])).toEqual(argsFor({}));
  },
);
