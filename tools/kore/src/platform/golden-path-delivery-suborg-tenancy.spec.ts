import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
} from "../config/index.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("../config/index.js");
vi.mock("./golden-path-delivery-app-references.js");
vi.mock("./golden-path-delivery-database-claims.js");

const sha = "a".repeat(40);
const digest = (c: string) => `sha256:${c.repeat(64)}`;
const base = fakeRepository();
const repository = {
  ...base,
  environment: {
    ...base.environment,
    platform: { domain: "kore.internal", organizationId: "platform" },
    gateway: { namespace: "g", name: "g", port: 8443 },
  },
};
const lock = {
  entries: {
    "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
    "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
  },
};

function git() {
  return fakeRunner((_command, args) =>
    args.includes("rev-parse")
      ? `${sha}\n`
      : "https://github.com/corekraft/kore.git\n",
  );
}

function withFlag(on: boolean, deliveryProject = true) {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: {
        "suborg-tenancy": on,
        "suborg-delivery-project": deliveryProject,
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
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(lock));
});

test("with suborg-tenancy on the values carry suborgTenancy, so the sync deploys each service into its suborg namespace", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    git(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.suborgTenancy).toBe(true);
});

test("with suborg-tenancy off the values carry no suborgTenancy, so the flag-off Application is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    git(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("suborgTenancy");
});

test("with suborg-tenancy on and suborg-delivery-project off the delivery is refused, naming the flag to turn on, because no suborg has the Argo CD project its workloads use", async () => {
  await expect(
    composeGoldenPathDelivery(
      withFlag(true, false),
      git(),
      "template.lock.json",
    ),
  ).rejects.toThrow(
    new Error(
      "suborg-tenancy is on in local but suborg-delivery-project is off, so no suborg has the Argo CD project that its workloads use; turn suborg-delivery-project on in the local overlay, or turn suborg-tenancy off",
    ),
  );
});

test("with both flags off the delivery composes, so the flag-off environment needs no suborg-delivery-project", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false, false),
    git(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("suborgTenancy");
});
