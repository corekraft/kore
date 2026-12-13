import { beforeEach, expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { externalStaticListenerArgs } from "./gateways.js";
import { featureEnabled } from "./features.js";

vi.mock("./features.js", () => ({
  featureEnabled: vi.fn(),
  externalGatewayStaticListenerFlag: "external-gateway-static-listener",
}));

vi.mock("./gateways-suborg-routes.js", () => ({
  externalGatewaySuborgRoutesErrors: vi.fn(() => []),
}));

const environment = fakeEnvironment({
  name: "nonprod",
  gateways: {
    internal: {
      namespace: "kore-system",
      name: "kore-gateway",
      port: 443,
      issuer: "kore-local-ca",
    },
    external: {
      namespace: "kore-system",
      name: "kore-gateway-external",
      port: 443,
      issuer: "letsencrypt-staging",
    },
  },
});

function flagsOn(...on: string[]): void {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    on.includes(flag),
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

test("with external-gateway-static-listener on, kore-platform-config is handed the external issuer, so the wildcard certificate is issued by it", () => {
  flagsOn("external-gateway-static-listener");
  expect(
    externalStaticListenerArgs(environment, "kore-platform-config"),
  ).toEqual(["--set-string", "externalGateway.issuer=letsencrypt-staging"]);
});

test("with external-gateway-static-listener off, kore-platform-config gets no external issuer argument, so its values are unchanged", () => {
  flagsOn();
  expect(
    externalStaticListenerArgs(environment, "kore-platform-config"),
  ).toEqual([]);
});

test("the external issuer is passed only to kore-platform-config, never to another component", () => {
  flagsOn("external-gateway-static-listener");
  expect(externalStaticListenerArgs(environment, "kore-platform-apis")).toEqual(
    [],
  );
});

test("with the static listener on and no issuer on gateways.external, the environment is refused, naming the field, the environment and both fixes", () => {
  flagsOn("external-gateway-static-listener");
  const external = {
    namespace: "kore-system",
    name: "kore-gateway-external",
    port: 443,
    issuer: "letsencrypt-staging",
  };
  const withoutIssuer = fakeEnvironment({
    name: "nonprod",
    gateways: {
      internal: {
        namespace: "kore-system",
        name: "kore-gateway",
        port: 443,
        issuer: "kore-local-ca",
      },
      external,
    },
  });
  Reflect.deleteProperty(external, "issuer");
  expect(() =>
    externalStaticListenerArgs(withoutIssuer, "kore-platform-config"),
  ).toThrow(
    "external-gateway-static-listener is on in environment nonprod, which needs an issuer on gateways.external: the external wildcard certificate comes from it; add an issuer to gateways.external, for example letsencrypt-staging, or turn external-gateway-static-listener off",
  );
});
