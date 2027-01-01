import { beforeEach, expect, test, vi } from "vitest";
import { catalogErrors } from "./catalog-errors.js";
import {
  crdGroupErrors,
  crdNameFormatErrors,
  providerCrdGroupErrors,
} from "./crd-ownership.js";
import { componentPatchErrors } from "./patch-validation.js";
import { takeOwnershipWithoutReason } from "./helm-options.js";
import { applicationNamespaceErrors } from "./application-namespace-errors.js";
import type { Component } from "./types.js";
import { fakeComponent, fakeEnvironment } from "./config-support.js";

vi.mock("./crd-ownership.js", () => ({
  crdGroupErrors: vi.fn(),
  crdNameFormatErrors: vi.fn(),
  providerCrdGroupErrors: vi.fn(),
}));
vi.mock("./patch-validation.js", () => ({ componentPatchErrors: vi.fn() }));
vi.mock("./helm-options.js", () => ({ takeOwnershipWithoutReason: vi.fn() }));
vi.mock("./application-namespace-errors.js", () => ({
  applicationNamespaceErrors: vi.fn(),
}));

const environment = fakeEnvironment({
  provider: "k3d",
  providerOwnedCRDGroups: { "k3s.cattle.io": "shipped by k3s" },
});

function component(name: string, ownsCRDs?: string[]): Component {
  return fakeComponent(ownsCRDs === undefined ? { name } : { name, ownsCRDs });
}

beforeEach(() => {
  vi.mocked(crdGroupErrors).mockReturnValue([]);
  vi.mocked(providerCrdGroupErrors).mockReturnValue([]);
  vi.mocked(crdNameFormatErrors).mockReturnValue([]);
  vi.mocked(componentPatchErrors).mockReturnValue([]);
  vi.mocked(takeOwnershipWithoutReason).mockReturnValue(false);
  vi.mocked(applicationNamespaceErrors).mockReturnValue([]);
});

test("a release that takes over objects without a reason is named, and the others are not", () => {
  vi.mocked(takeOwnershipWithoutReason).mockImplementation(
    (candidate) => candidate.name === "kore-postgresql-api",
  );
  expect(
    catalogErrors(environment, [
      component("kore-registry"),
      component("kore-postgresql-api"),
    ]),
  ).toEqual([
    "kore-postgresql-api: helm.takeOwnership requires a reason naming what it adopts",
  ]);
});

test("a catalog with no problems reports none, and every check runs once", () => {
  const components = [component("kore-registry", ["certs.example.com"])];
  expect(catalogErrors(environment, components)).toEqual([]);
  expect(vi.mocked(crdGroupErrors).mock.calls).toEqual([[components]]);
  expect(vi.mocked(providerCrdGroupErrors).mock.calls).toEqual([
    ["k3d", { "k3s.cattle.io": "shipped by k3s" }, components, undefined],
  ]);
  expect(vi.mocked(crdNameFormatErrors).mock.calls).toEqual([
    ["kore-registry", ["certs.example.com"]],
  ]);
  expect(vi.mocked(componentPatchErrors).mock.calls).toEqual([[components[0]]]);
});

test("the provider-owned group check reads the environment's features, so a managed host that lists the k3s host flag is checked for the k3s groups", () => {
  const features = { "k3s-kubelet-reserves": false };
  const managed = fakeEnvironment({
    provider: "managed",
    providerOwnedCRDGroups: { "k3s.cattle.io": "k3s ships it" },
    features,
  });
  const components = [component("kore-registry")];
  expect(catalogErrors(managed, components)).toEqual([]);
  expect(vi.mocked(providerCrdGroupErrors).mock.calls).toEqual([
    ["managed", { "k3s.cattle.io": "k3s ships it" }, components, features],
  ]);
});

test("the catalog-wide CRD group errors come first, then the provider-owned group errors", () => {
  vi.mocked(crdGroupErrors).mockReturnValue(["group clash"]);
  vi.mocked(providerCrdGroupErrors).mockReturnValue(["provider clash"]);
  expect(catalogErrors(environment, [component("kore-ui")])).toEqual([
    "group clash",
    "provider clash",
  ]);
});

test("a component without ownsCRDs is checked against an empty list of names", () => {
  catalogErrors(environment, [component("kore-ui")]);
  expect(vi.mocked(crdNameFormatErrors).mock.calls).toEqual([["kore-ui", []]]);
});

test("each component's name errors and patch errors follow the catalog-wide errors, in component order", () => {
  vi.mocked(crdGroupErrors).mockReturnValue(["catalog-wide"]);
  vi.mocked(crdNameFormatErrors)
    .mockReturnValueOnce(["kore-registry: bad name"])
    .mockReturnValueOnce([]);
  vi.mocked(componentPatchErrors)
    .mockReturnValueOnce([])
    .mockReturnValueOnce(["kore-ui: patch error"]);
  expect(
    catalogErrors(environment, [
      component("kore-registry", ["bad"]),
      component("kore-ui", ["ok.example.com"]),
    ]),
  ).toEqual([
    "catalog-wide",
    "kore-registry: bad name",
    "kore-ui: patch error",
  ]);
});

test("the applicationNamespace errors are reported after the CRD and patch errors, and each one is named as the catalog's error", () => {
  const components = [component("kore-grants-certificate")];
  vi.mocked(crdGroupErrors).mockReturnValue(["catalog-wide"]);
  vi.mocked(applicationNamespaceErrors).mockReturnValue([
    "kore-grants-certificate: applicationNamespace must be a boolean. Set it to true or false in infra/catalog/components.yaml.",
  ]);
  expect(catalogErrors(environment, components)).toEqual([
    "catalog-wide",
    "kore-grants-certificate: applicationNamespace must be a boolean. Set it to true or false in infra/catalog/components.yaml.",
  ]);
  expect(vi.mocked(applicationNamespaceErrors).mock.calls).toEqual([
    [components],
  ]);
});
