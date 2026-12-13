import { expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { gateOverlayRealDomain } from "./overlay-real-domain.js";

vi.mock("./features.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./features.js")>()),
  featureEnabled: vi.fn(),
}));

const nonprodPlatform = {
  domain: "nonprod.corekraft.ca",
  internalDomain: "internal.nonprod.corekraft.ca",
  organizationId: "platform",
};
const nonprodGateways = {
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
    issuer: "letsencrypt-production",
  },
};

test("holds the nonprod domains and external issuer at their main values while overlay-real-domain is off, and keeps the internal gateway", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    gateOverlayRealDomain(
      fakeEnvironment({
        name: "nonprod",
        features: { "overlay-real-domain": false },
        platform: nonprodPlatform,
        gateways: nonprodGateways,
      }),
    ),
  ).toStrictEqual(
    fakeEnvironment({
      name: "nonprod",
      features: { "overlay-real-domain": false },
      platform: {
        domain: "kore.internal",
        internalDomain: "internal.kore.internal",
        organizationId: "platform",
      },
      gateways: {
        internal: nonprodGateways.internal,
        external: {
          namespace: "kore-system",
          name: "kore-gateway-external",
          port: 443,
          issuer: "letsencrypt-staging",
        },
      },
    }),
  );
});

test("keeps the nonprod domains and external issuer while overlay-real-domain is on", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const environment = fakeEnvironment({
    name: "nonprod",
    features: { "overlay-real-domain": true },
    platform: nonprodPlatform,
    gateways: nonprodGateways,
  });
  expect(gateOverlayRealDomain(environment)).toStrictEqual(environment);
});

const prodPlatform = {
  domain: "corekraft.ca",
  internalDomain: "internal.corekraft.ca",
  organizationId: "platform",
};
const prodGateways = {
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
    issuer: "letsencrypt-production",
  },
};

test("holds the prod domains at their placeholders while overlay-real-domain-prod is off, and keeps the prod external issuer", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    gateOverlayRealDomain(
      fakeEnvironment({
        name: "prod",
        features: { "overlay-real-domain-prod": false },
        platform: prodPlatform,
        gateways: prodGateways,
      }),
    ),
  ).toStrictEqual(
    fakeEnvironment({
      name: "prod",
      features: { "overlay-real-domain-prod": false },
      platform: {
        domain: "kore.internal",
        internalDomain: "internal.kore.internal",
        organizationId: "platform",
      },
      gateways: prodGateways,
    }),
  );
});

test("keeps the prod domains and external issuer while overlay-real-domain-prod is on", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const environment = fakeEnvironment({
    name: "prod",
    features: { "overlay-real-domain-prod": true },
    platform: prodPlatform,
    gateways: prodGateways,
  });
  expect(gateOverlayRealDomain(environment)).toStrictEqual(environment);
});

test("holds the prod domains while only the nonprod overlay-real-domain flag is on, because prod keys on its own flag", () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag === "overlay-real-domain",
  );
  expect(
    gateOverlayRealDomain(
      fakeEnvironment({
        name: "prod",
        features: {
          "overlay-real-domain": true,
          "overlay-real-domain-prod": false,
        },
        platform: prodPlatform,
        gateways: prodGateways,
      }),
    ),
  ).toStrictEqual(
    fakeEnvironment({
      name: "prod",
      features: {
        "overlay-real-domain": true,
        "overlay-real-domain-prod": false,
      },
      platform: {
        domain: "kore.internal",
        internalDomain: "internal.kore.internal",
        organizationId: "platform",
      },
      gateways: prodGateways,
    }),
  );
});

test("leaves an overlay that does not declare overlay-real-domain unchanged, so local, vps and managed-example keep their domains", () => {
  const environment = fakeEnvironment({
    name: "nonprod",
    platform: nonprodPlatform,
    gateways: nonprodGateways,
  });
  expect(gateOverlayRealDomain(environment)).toStrictEqual(environment);
});
