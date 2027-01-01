import { beforeEach, expect, test, vi } from "vitest";
import { backupJobNamespace, freshnessNamespace } from "../cluster/index.js";
import { databaseBackupsFlag, featureEnabled } from "../config/index.js";
import { platformNamespaces } from "./platform-namespaces.js";
import { componentOf, repositoryOf } from "./gate-unit-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));

const repository = repositoryOf({ kubeContext: "k3d-kore-local" }, [
  componentOf("registry", { namespace: "registry-ns" }),
  componentOf("cache", {
    namespace: "registry-ns",
    applicationNamespace: false,
  }),
  componentOf("grants", { namespace: "grants", applicationNamespace: true }),
  componentOf("shared", {
    namespace: "registry-ns",
    applicationNamespace: true,
  }),
]);

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(false);
});

test("the platform namespaces are the fixed system namespaces and each namespace that no application component is the only holder of, sorted and unique", () => {
  expect(platformNamespaces(repository)).toEqual([
    "kore-system",
    "kube-node-lease",
    "kube-public",
    "kube-system",
    "registry-ns",
  ]);
});

test("while database-backups is on, the backup job namespace and the freshness namespace are listed too", () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === databaseBackupsFlag,
  );
  expect(platformNamespaces(repository)).toEqual([
    backupJobNamespace,
    freshnessNamespace,
    "kore-system",
    "kube-node-lease",
    "kube-public",
    "kube-system",
    "registry-ns",
  ]);
});

const flaggedGrants = repositoryOf({ kubeContext: "k3d-kore-local" }, [
  componentOf("registry", { namespace: "registry-ns" }),
  componentOf("grants-certificate", {
    namespace: "grants",
    applicationNamespace: true,
    featureFlag: "grants-service",
  }),
]);

test("while grants-service is off, the application component's namespace stays a platform namespace, as it is on main", () => {
  expect(platformNamespaces(flaggedGrants)).toEqual([
    "grants",
    "kore-system",
    "kube-node-lease",
    "kube-public",
    "kube-system",
    "registry-ns",
  ]);
});

test("while grants-service is on, the application component's namespace leaves the platform namespaces", () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "grants-service",
  );
  expect(platformNamespaces(flaggedGrants)).toEqual([
    "kore-system",
    "kube-node-lease",
    "kube-public",
    "kube-system",
    "registry-ns",
  ]);
});
