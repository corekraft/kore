import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  internalDomain,
  internalGateway,
  keycloakHostname,
  platformPlan,
} from "../config/index.js";
import { claimedNameValues } from "./golden-path-delivery-claimed-names.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { git, koreRepositoryURL } from "./kore-repository.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("../config/index.js");
vi.mock("./golden-path-delivery-claimed-names.js");
vi.mock("./golden-path-delivery-app-references.js");
vi.mock("./golden-path-delivery-database-claims.js");
vi.mock("./kore-repository.js");

const sha = "a".repeat(40);
const digest = (c: string) => `sha256:${c.repeat(64)}`;
const base = fakeRepository();
const repository = {
  ...base,
  environment: {
    ...base.environment,
    platform: { domain: "kore.internal", organizationId: "platform" },
    gateways: {
      internal: {
        name: "kore-gateway",
        namespace: "kore-system",
        port: 443,
        issuer: "kore-local-ca",
      },
      external: {
        name: "kore-edge",
        namespace: "kore-edge",
        port: 443,
        issuer: "kore-edge-ca",
      },
    },
  },
};
const lock = {
  entries: {
    "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
    "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
  },
};

function withFlags(listeners: boolean) {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        "suborg-tenancy": true,
        "suborg-delivery-project": true,
        "service-listener-sets": listeners,
      },
    },
  };
}

beforeEach(() => {
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery" }),
  ]);
  vi.mocked(gatewayClassName).mockReturnValue("agentgateway");
  vi.mocked(keycloakHostname).mockReturnValue("keycloak.kore.internal");
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(internalDomain).mockReturnValue("internal.kore.internal");
  vi.mocked(internalGateway).mockReturnValue({
    name: "kore-gateway",
    namespace: "kore-system",
    port: 443,
  });
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(lock));
  vi.mocked(git).mockResolvedValue(sha);
  vi.mocked(koreRepositoryURL).mockResolvedValue(
    "https://github.com/corekraft/kore.git",
  );
  vi.mocked(claimedNameValues).mockResolvedValue({});
});

test("with service-listener-sets on, the composed values carry the claimed names read at the revision", async () => {
  vi.mocked(claimedNameValues).mockResolvedValue({
    claimedNames: { shop: ["shop.example.com"] },
  });
  const composed = await composeGoldenPathDelivery(
    withFlags(true),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).toMatchObject({
    claimedNames: { shop: ["shop.example.com"] },
  });
  expect(claimedNameValues).toHaveBeenCalledWith(
    expect.objectContaining({
      goldenPathDelivery: expect.objectContaining({ revision: sha }),
    }),
    expect.anything(),
    sha,
  );
});

test("with service-listener-sets on the values carry the flag, the internal domain, and the internal and external Gateways", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlags(true),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).toMatchObject({
    serviceListenerSets: true,
    ingress: {
      platformDomain: "kore.internal",
      internalDomain: "internal.kore.internal",
      internalGateway: { name: "kore-gateway", namespace: "kore-system" },
      externalGateway: {
        name: "kore-edge",
        namespace: "kore-edge",
        issuer: "kore-edge-ca",
      },
    },
  });
});

test("with service-listener-sets on and no external Gateway declared, the values carry no externalGateway", async () => {
  const declared = withFlags(true);
  const composed = await composeGoldenPathDelivery(
    {
      ...declared,
      environment: {
        ...declared.environment,
        gateways: { internal: repository.environment.gateways.internal },
      },
    },
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.ingress).not.toHaveProperty(
    "externalGateway",
  );
});

test("with service-listener-sets off the values carry no listener value, so the flag-off Application is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlags(false),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("serviceListenerSets");
  expect(composed.goldenPathDelivery?.ingress).not.toHaveProperty(
    "internalDomain",
  );
  expect(composed.goldenPathDelivery?.ingress).not.toHaveProperty(
    "internalGateway",
  );
});
