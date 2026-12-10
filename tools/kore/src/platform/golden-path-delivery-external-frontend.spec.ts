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
import { withLockedApplicationImages } from "./golden-path-delivery-app-lock.js";
import {
  derivedValues,
  migrationHookValues,
} from "./golden-path-delivery-derived.js";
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
vi.mock("./golden-path-delivery-app-lock.js");
vi.mock("./golden-path-delivery-derived.js");
vi.mock("./golden-path-delivery-database-claims.js");
vi.mock("./golden-path-delivery-undercurrent.js");
vi.mock("./kore-repository.js");

const digest = (c: string) => `sha256:${c.repeat(64)}`;
const lock = {
  entries: {
    "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
    "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
  },
};

function withFlag(on: boolean) {
  const base = fakeRepository();
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { "golden-path-external-frontend": on },
    },
  };
}

beforeEach(() => {
  vi.mocked(withLockedApplicationImages).mockImplementation(
    async (repo) => repo,
  );
  vi.mocked(derivedValues).mockResolvedValue({});
  vi.mocked(migrationHookValues).mockReturnValue({});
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
  vi.mocked(git).mockResolvedValue("a".repeat(40));
  vi.mocked(koreRepositoryURL).mockResolvedValue(
    "https://github.com/corekraft/kore.git",
  );
});

test("with golden-path-external-frontend on the values carry the flag, so the ApplicationSet passes it to each workload", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).toMatchObject({
    goldenPathExternalFrontend: true,
  });
});

test("with golden-path-external-frontend off the values carry no flag value, so the flag-off Application is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    fakeRunner(() => ""),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty(
    "goldenPathExternalFrontend",
  );
});
