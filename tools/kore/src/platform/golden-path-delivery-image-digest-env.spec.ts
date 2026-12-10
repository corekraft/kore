import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
} from "../config/index.js";
import { composeGoldenPathDelivery } from "./golden-path-delivery.js";
import { git, koreRepositoryURL } from "./kore-repository.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("node:fs/promises");
vi.mock("../config/index.js");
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
    gateway: { namespace: "g", name: "g", port: 8443 },
  },
};
const lock = {
  entries: {
    "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
    "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
  },
};

function withFlag(on: boolean) {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { "golden-path-image-digest-env": on },
    },
  };
}

beforeEach(() => {
  vi.mocked(git).mockResolvedValue(sha);
  vi.mocked(koreRepositoryURL).mockResolvedValue(
    "https://github.com/corekraft/kore.git",
  );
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

test("with golden-path-image-digest-env on the values carry imageDigestEnv, so the sync passes each workload the flag (dark until proven)", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    fakeRunner().runner,
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.imageDigestEnv).toBe(true);
});

test("with golden-path-image-digest-env off the values carry no imageDigestEnv, so the flag-off Application is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    fakeRunner().runner,
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("imageDigestEnv");
});
