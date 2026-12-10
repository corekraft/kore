import { beforeEach, expect, test, vi } from "vitest";
import { foreignCertificateNames } from "../config/index.js";
import { claimedNameValues } from "./golden-path-delivery-claimed-names.js";
import { serviceRecords } from "./golden-path-delivery-database-claims.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("./golden-path-delivery-database-claims.js");

const revision = "a".repeat(40);

const shop = {
  file: "infra/environments/vps/services/shop.json",
  name: "shop",
  organization: "acme",
  gateway: "external",
  hostnames: ["shop.example.com"],
  databases: undefined,
  migration: undefined,
};

const blog = {
  file: "infra/environments/vps/services/blog.json",
  name: "blog",
  organization: "acme",
  gateway: "internal",
  hostnames: undefined,
  databases: undefined,
  migration: undefined,
};

function repositoryWith(options: {
  listeners: boolean;
  externalGateway: boolean;
}) {
  const base = fakeRepository();
  return {
    ...base,
    environment: {
      ...base.environment,
      name: "vps",
      features: {
        "suborg-tenancy": true,
        "service-listener-sets": options.listeners,
      },
      gateways: options.externalGateway
        ? {
            external: {
              name: "kore-edge",
              namespace: "kore-edge",
              port: 443,
              issuer: "kore-edge-ca",
            },
          }
        : {},
    },
    goldenPathDelivery: {
      repoURL: "https://github.com/corekraft/kore.git",
      revision,
      environment: "vps",
      templateImages: {},
      suborgTenancy: true,
      ingress: {
        platformDomain: "kore.internal",
        gatewayClassName: "agentgateway",
      },
    },
  };
}

beforeEach(() => {
  vi.mocked(serviceRecords).mockResolvedValue([shop, blog]);
  vi.mocked(foreignCertificateNames).mockImplementation((services) =>
    services[0]?.name === "shop" ? ["shop.example.com"] : [],
  );
});

test("a service with a foreign claimed name maps to that name, read at the revision", async () => {
  const { runner } = fakeRunner();
  const repository = repositoryWith({ listeners: true, externalGateway: true });

  const values = await claimedNameValues(repository, runner, revision);

  expect(values).toEqual({ claimedNames: { shop: ["shop.example.com"] } });
  expect(serviceRecords).toHaveBeenCalledWith(repository, runner, revision);
});

test("the claimed names are checked against the composed platform domain", async () => {
  const { runner } = fakeRunner();

  await claimedNameValues(
    repositoryWith({ listeners: true, externalGateway: true }),
    runner,
    revision,
  );

  expect(foreignCertificateNames).toHaveBeenCalledWith(
    [expect.objectContaining({ name: "shop" })],
    "kore.internal",
  );
});

test("a service with no claimed name has no entry, and the map is not passed empty", async () => {
  vi.mocked(serviceRecords).mockResolvedValue([blog]);
  const { runner } = fakeRunner();

  const values = await claimedNameValues(
    repositoryWith({ listeners: true, externalGateway: true }),
    runner,
    revision,
  );

  expect(values).toEqual({});
});

test("with service-listener-sets off it reads no record and returns no map", async () => {
  const { runner } = fakeRunner();

  const values = await claimedNameValues(
    repositoryWith({ listeners: false, externalGateway: true }),
    runner,
    revision,
  );

  expect(values).toEqual({});
  expect(serviceRecords).not.toHaveBeenCalled();
});

test("a claimed name with no external Gateway is refused, naming the record, the service and gateways.external", async () => {
  const { runner } = fakeRunner();

  await expect(
    claimedNameValues(
      repositoryWith({ listeners: true, externalGateway: false }),
      runner,
      revision,
    ),
  ).rejects.toThrow(
    /infra\/environments\/vps\/services\/shop\.json.*shop.*gateways\.external/,
  );
});
