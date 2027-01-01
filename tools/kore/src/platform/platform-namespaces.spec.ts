import { beforeEach, expect, test, vi } from "vitest";
import { backupJobNamespace, freshnessNamespace } from "../cluster/index.js";
import { databaseBackupsFlag, featureEnabled } from "../config/index.js";
import {
  fixedSystemNamespaces,
  platformNamespaces,
} from "./platform-namespaces.js";
import { componentOf, repositoryOf } from "./gate-unit-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));

const repository = repositoryOf({ kubeContext: "k3d-kore-local" }, [
  componentOf("registry", { namespace: "registry-ns" }),
  componentOf("grants", { namespace: "grants", applicationNamespace: true }),
]);

beforeEach(() => {
  vi.mocked(featureEnabled).mockReturnValue(false);
});

test("the fixed system namespaces are kore-system, kube-system, kube-public and kube-node-lease", () => {
  expect(fixedSystemNamespaces).toEqual([
    "kore-system",
    "kube-system",
    "kube-public",
    "kube-node-lease",
  ]);
});

test("the platform namespaces are the fixed system namespaces and each catalog namespace that is not an application namespace, sorted", () => {
  expect(platformNamespaces(repository)).toEqual([
    "kore-system",
    "kube-node-lease",
    "kube-public",
    "kube-system",
    "registry-ns",
  ]);
});

test("a component with applicationNamespace true leaves its namespace out, and one with it false keeps its namespace in", () => {
  const mixed = repositoryOf({ kubeContext: "k3d-kore-local" }, [
    componentOf("grants", { namespace: "grants", applicationNamespace: true }),
    componentOf("registry", {
      namespace: "registry-ns",
      applicationNamespace: false,
    }),
  ]);

  expect(platformNamespaces(mixed)).not.toContain("grants");
  expect(platformNamespaces(mixed)).toContain("registry-ns");
});

test("a namespace that holds a platform component stays listed even when another component in it is an application namespace", () => {
  const shared = repositoryOf({ kubeContext: "k3d-kore-local" }, [
    componentOf("grants", { namespace: "shared", applicationNamespace: true }),
    componentOf("registry", { namespace: "shared" }),
  ]);

  expect(platformNamespaces(shared)).toContain("shared");
});

test("a namespace that several components share is listed once", () => {
  const twice = repositoryOf({ kubeContext: "k3d-kore-local" }, [
    componentOf("registry", { namespace: "registry-ns" }),
    componentOf("cache", { namespace: "registry-ns" }),
  ]);

  expect(platformNamespaces(twice)).toEqual([
    "kore-system",
    "kube-node-lease",
    "kube-public",
    "kube-system",
    "registry-ns",
  ]);
});

test("while database-backups is off, no backup namespace is listed", () => {
  expect(platformNamespaces(repository)).not.toContain(backupJobNamespace);
  expect(platformNamespaces(repository)).not.toContain(freshnessNamespace);
});

test("while database-backups is on, the backup job namespace and the freshness namespace are listed", () => {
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
