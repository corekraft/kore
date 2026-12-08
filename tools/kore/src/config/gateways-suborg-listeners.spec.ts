import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "./features.js";
import { sharedGatewayArgs, suborgListenerArgs } from "./gateways.js";
import type { Environment } from "./types.js";

vi.mock("./features.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./features.js")>()),
  featureEnabled: vi.fn(),
}));

const environment = {
  name: "local",
  gateway: { namespace: "kore-system", name: "kore-gateway", port: 8443 },
} as unknown as Environment;
const plan = () => ({ domain: "kore.internal", organizationId: "platform" });
const flags = (...on: string[]) =>
  vi.mocked(featureEnabled).mockImplementation((_, flag) => on.includes(flag));
const sharedOnly = ["platform-shared-gateway"];
const listeners = [...sharedOnly, "suborg-gateway-listeners"];
const withListenerSets = [...listeners, "service-listener-sets"];
const values = (prefix: string, domain: string) => [
  "--set-string",
  `${prefix}.name=kore-gateway`,
  "--set-string",
  `${prefix}.namespace=kore-system`,
  "--set-string",
  `${prefix}.domain=${domain}`,
];
const delivery = () =>
  sharedGatewayArgs(environment, "kore-golden-path-delivery", plan);
const listenerArgs = (component: string) =>
  suborgListenerArgs(environment, component, ["canary", "acme"], plan);

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
});

test("with suborg-gateway-listeners on only the golden-path delivery takes the platform domain, and Keycloak keeps the organization's domain", () => {
  flags(...listeners);
  expect(delivery()).toEqual(values("ingress.sharedGateway", "kore.internal"));
  expect(
    sharedGatewayArgs(environment, "kore-platform-keycloak", plan),
  ).toEqual(values("sharedGateway", "platform.kore.internal"));
});

test("without suborg-gateway-listeners, or with service-listener-sets on too, the golden-path delivery takes the organization's domain", () => {
  for (const on of [sharedOnly, withListenerSets]) {
    flags(...on);
    expect(delivery()).toEqual(
      values("ingress.sharedGateway", "platform.kore.internal"),
    );
  }
});

test("the certificate and Gateway charts are given each declared suborg and the platform domain while the flag is on", () => {
  flags(...listeners);
  for (const component of ["kore-local-tls", "kore-platform-config"]) {
    expect(listenerArgs(component)).toEqual([
      "--set-json",
      'suborgListeners.names=["canary","acme"]',
      "--set-string",
      "suborgListeners.domain=kore.internal",
    ]);
  }
});

test("no other chart is given listener values, and none is while the flag is off or service-listener-sets is on", () => {
  flags(...listeners);
  for (const component of [
    "kore-golden-path-delivery",
    "kore-platform-apis",
    "kore-platform-dns",
  ]) {
    expect(listenerArgs(component)).toEqual([]);
  }
  for (const on of [sharedOnly, withListenerSets]) {
    flags(...on);
    expect(listenerArgs("kore-local-tls")).toEqual([]);
  }
});
