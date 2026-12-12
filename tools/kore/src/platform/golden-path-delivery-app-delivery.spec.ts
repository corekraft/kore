import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
  registryPlan,
} from "../config/index.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { appImageGhcrPullValues } from "./golden-path-delivery-app-references.js";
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

function withFlag(on: boolean) {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { "app-delivery": on },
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
  vi.mocked(registryPlan).mockReturnValue({
    address: "registry.kore.internal:5000",
    host: "registry.kore.internal",
    port: "5000",
  });
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(lock));
  vi.mocked(appImageGhcrPullValues).mockReturnValue({});
});

test("with app-delivery on the values carry appDelivery, so the sync gives each Application its release file (ADR 0172)", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    git(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.appDelivery).toBe(true);
});

test("with app-delivery off the values carry no appDelivery, so the flag-off Application is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    git(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("appDelivery");
});

test("with app-delivery on the values carry the environment's registry address, so each Application pulls its release from that registry", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    git(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.registryAddress).toBe(
    "registry.kore.internal:5000",
  );
});

test("with app-delivery off the values carry no registry address, so the flag-off render is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    git(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("registryAddress");
});

test("the values of app-image-ghcr-pull are composed into the delivery values", async () => {
  vi.mocked(appImageGhcrPullValues).mockReturnValue({ appImageGhcrPull: true });
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    git(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.appImageGhcrPull).toBe(true);
});
