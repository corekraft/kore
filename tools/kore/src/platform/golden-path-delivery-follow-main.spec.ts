import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
} from "../config/index.js";
import { withLockedApplicationImages } from "./golden-path-delivery-app-lock.js";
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
vi.mock("./golden-path-delivery-database-claims.js");
vi.mock("./golden-path-delivery-derived.js");
vi.mock("./golden-path-delivery-undercurrent.js");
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

function runner() {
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
      features: { "golden-path-follow-main": on },
    },
  };
}

beforeEach(() => {
  vi.mocked(withLockedApplicationImages).mockImplementation(
    async (repo) => repo,
  );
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

test("with golden-path-follow-main on the values carry followMain, so the sync is told to follow main", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    runner(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.followMain).toBe(true);
});

test("with golden-path-follow-main on the values keep the checked-out commit as the revision, so the records are read at that commit", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(true),
    runner(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.revision).toBe(sha);
});

test("with golden-path-follow-main off the values carry no followMain, so the flag-off values are unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withFlag(false),
    runner(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("followMain");
  expect(composed.goldenPathDelivery?.revision).toBe(sha);
});
