import { expect, test, vi } from "vitest";
import { applicationNamespaceErrors } from "./application-namespace-errors.js";
import { fakeComponent } from "./config-support.js";

vi.mock("./system-namespaces.js", () => ({
  fixedSystemNamespaces: ["kube-system"],
}));

test("a component that does not set applicationNamespace, or sets it false, is never refused", () => {
  expect(
    applicationNamespaceErrors([
      fakeComponent({ name: "kore-signin", namespace: "kube-system" }),
      fakeComponent({
        name: "kore-registry",
        namespace: "registry",
        applicationNamespace: false,
      }),
    ]),
  ).toEqual([]);
});

test("a value of applicationNamespace that is not a boolean is refused, and the message names the file to edit", () => {
  const component = Object.assign(
    fakeComponent({ name: "kore-grants-certificate", namespace: "grants" }),
    { applicationNamespace: "yes" },
  );
  expect(applicationNamespaceErrors([component])).toEqual([
    "kore-grants-certificate: applicationNamespace must be a boolean. Set it to true or false in infra/catalog/components.yaml.",
  ]);
});

test("applicationNamespace true is refused in a fixed system namespace, and the message names the namespace and the fix", () => {
  expect(
    applicationNamespaceErrors([
      fakeComponent({
        name: "kore-signin",
        namespace: "kube-system",
        applicationNamespace: true,
      }),
    ]),
  ).toEqual([
    "kore-signin: applicationNamespace is refused in fixed system namespace kube-system, which is always a platform namespace. Remove applicationNamespace from kore-signin, or give it its own application namespace.",
  ]);
});

test("applicationNamespace true is refused beside a component that does not set the field, and the message names that component", () => {
  expect(
    applicationNamespaceErrors([
      fakeComponent({
        name: "kore-grants-certificate",
        namespace: "grants",
        applicationNamespace: true,
      }),
      fakeComponent({ name: "kore-registry", namespace: "grants" }),
    ]),
  ).toEqual([
    "kore-grants-certificate: applicationNamespace is refused because namespace grants also holds kore-registry, which does not set applicationNamespace. Give kore-grants-certificate its own namespace, or remove applicationNamespace from kore-grants-certificate.",
  ]);
});

test("applicationNamespace true is accepted when its namespace holds no component without the field", () => {
  expect(
    applicationNamespaceErrors([
      fakeComponent({
        name: "kore-grants-certificate",
        namespace: "grants",
        applicationNamespace: true,
      }),
    ]),
  ).toEqual([]);
});
