import { expect, test, vi } from "vitest";
import { fakeEnvironment } from "./config-support.js";
import { featureEnabled } from "./features.js";
import { gateOverlayMirrorValues } from "./overlay-mirror-values.js";

vi.mock("./features.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./features.js")>()),
  featureEnabled: vi.fn(),
}));

const mirror = "ghcr.io/corekraft/kore/mirror";
const imagePolicy = ["infra/environments/nonprod/values/image-policy.yaml"];
const sealedSecrets = [
  "infra/environments/nonprod/values/mirror/sealed-secrets.yaml",
];
const loki = ["infra/environments/nonprod/values/loki.yaml"];

test("drops platformMirror, enrollmentExemptions, componentSources and every componentValues entry but kore-image-policy and sealed-secrets while overlay-mirror-values is off", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    gateOverlayMirrorValues(
      fakeEnvironment({
        name: "nonprod",
        features: { "overlay-mirror-values": false },
        platformMirror: mirror,
        enrollmentExemptions: {
          "cosign-system": "the verifier's own namespace",
        },
        componentSources: { "kore-crossplane-functions": "infra/functions" },
        componentValues: {
          "kore-image-policy": imagePolicy,
          "sealed-secrets": sealedSecrets,
          loki,
        },
      }),
    ),
  ).toStrictEqual(
    fakeEnvironment({
      name: "nonprod",
      features: { "overlay-mirror-values": false },
      componentValues: {
        "kore-image-policy": imagePolicy,
        "sealed-secrets": sealedSecrets,
      },
    }),
  );
});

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

test("holds the nonprod domains and external issuer at their main values while overlay-mirror-values is off, and keeps the internal gateway", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  expect(
    gateOverlayMirrorValues(
      fakeEnvironment({
        name: "nonprod",
        features: { "overlay-mirror-values": false },
        platform: nonprodPlatform,
        gateways: nonprodGateways,
      }),
    ),
  ).toStrictEqual(
    fakeEnvironment({
      name: "nonprod",
      features: { "overlay-mirror-values": false },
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

test("keeps the nonprod domains and external issuer while overlay-mirror-values is on", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const environment = fakeEnvironment({
    name: "nonprod",
    features: { "overlay-mirror-values": true },
    platform: nonprodPlatform,
    gateways: nonprodGateways,
  });
  expect(gateOverlayMirrorValues(environment)).toStrictEqual(environment);
});

test("leaves prod's domains and external issuer unchanged while overlay-mirror-values is off, because prod holds no value", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const environment = fakeEnvironment({
    name: "prod",
    features: { "overlay-mirror-values": false },
    platform: {
      domain: "kore.internal",
      internalDomain: "internal.kore.internal",
      organizationId: "platform",
    },
    gateways: {
      external: {
        namespace: "kore-system",
        name: "kore-gateway-external",
        port: 443,
        issuer: "letsencrypt-production",
      },
    },
  });
  expect(gateOverlayMirrorValues(environment)).toStrictEqual(environment);
});

test("leaves an overlay that does not declare overlay-mirror-values unchanged, so local, vps and managed-example keep their keys", () => {
  const environment = fakeEnvironment({
    name: "vps",
    platformMirror: mirror,
    enrollmentExemptions: { "cosign-system": "the verifier's own namespace" },
    componentSources: { "kore-crossplane-functions": "infra/functions" },
    componentValues: { loki },
  });
  expect(gateOverlayMirrorValues(environment)).toStrictEqual(environment);
});

test("keeps platformMirror, enrollmentExemptions, componentSources and every componentValues entry while overlay-mirror-values is on", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const environment = fakeEnvironment({
    name: "prod",
    features: { "overlay-mirror-values": true },
    platformMirror: mirror,
    enrollmentExemptions: { "cosign-system": "the verifier's own namespace" },
    componentSources: { "kore-crossplane-functions": "infra/functions" },
    componentValues: {
      "kore-image-policy": imagePolicy,
      "sealed-secrets": sealedSecrets,
      loki,
    },
  });
  expect(gateOverlayMirrorValues(environment)).toStrictEqual(environment);
});
