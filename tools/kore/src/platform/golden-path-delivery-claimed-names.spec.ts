import { beforeEach, expect, test, vi } from "vitest";
import { claimedNameValues } from "./golden-path-delivery-claimed-names.js";
import { git } from "./kore-repository.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  servicesDirectory: (environment: string) =>
    `infra/environments/${environment}/services`,
  serviceRegistrationsDirectory: "infra/services",
}));
vi.mock("./kore-repository.js");

const revision = "a".repeat(40);
const records = {
  shop: {
    kind: "Service",
    metadata: { name: "shop" },
    spec: {
      organization: "acme",
      gateway: "external",
      hostnames: ["shop.example.com"],
    },
  },
  blog: {
    kind: "Service",
    metadata: { name: "blog" },
    spec: { organization: "acme", gateway: "internal" },
  },
};

function committed(recordsByName: Record<string, object>) {
  vi.mocked(git).mockImplementation(async (_repository, _runner, args) => {
    if (args[0] === "ls-tree") {
      return Object.keys(recordsByName)
        .map((name) => `infra/environments/vps/services/${name}.json`)
        .concat("infra/environments/vps/services/shop.release.json")
        .join("\n");
    }
    const name = /services\/(.*)\.json$/.exec(args[1]!.split(":")[1]!)![1]!;
    return JSON.stringify(recordsByName[name]);
  });
}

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
  vi.mocked(git).mockReset();
});

test("a service with a foreign claimed name maps to that name, read at the revision", async () => {
  committed(records);
  const { runner } = fakeRunner();

  const values = await claimedNameValues(
    repositoryWith({ listeners: true, externalGateway: true }),
    runner,
    revision,
  );

  expect(values).toEqual({ claimedNames: { shop: ["shop.example.com"] } });
  expect(git).toHaveBeenCalledWith(
    expect.anything(),
    runner,
    expect.arrayContaining(["ls-tree"]),
  );
  expect(git).toHaveBeenCalledWith(expect.anything(), runner, [
    "show",
    `${revision}:infra/environments/vps/services/shop.json`,
  ]);
});

test("a service with no claimed name has no entry, and the map is not passed empty", async () => {
  committed({ blog: records.blog });
  const { runner } = fakeRunner();

  const values = await claimedNameValues(
    repositoryWith({ listeners: true, externalGateway: true }),
    runner,
    revision,
  );

  expect(values).toEqual({});
});

test("with service-listener-sets off it reads no record and returns no map", async () => {
  committed(records);
  const { runner } = fakeRunner();

  const values = await claimedNameValues(
    repositoryWith({ listeners: false, externalGateway: true }),
    runner,
    revision,
  );

  expect(values).toEqual({});
  expect(git).not.toHaveBeenCalled();
});

test("a claimed name with no external Gateway is refused, naming the record, the service and gateways.external", async () => {
  committed(records);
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
