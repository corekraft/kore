import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
} from "../config/index.js";
import { withLockedApplicationImages } from "./golden-path-delivery-app-lock.js";
import { followRevisionValues } from "./golden-path-delivery-derived.js";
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

test("the values carry the followProof that the proof-revision rule returns, so the sync follows the proof branch", async () => {
  vi.mocked(followRevisionValues).mockReturnValue({
    followProof: "golden-path-databases",
  });
  const composed = await composeGoldenPathDelivery(
    repository,
    runner(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.followProof).toBe(
    "golden-path-databases",
  );
});

test("the values keep the checked-out commit as the revision when a proof branch is followed, so the records are read at that commit", async () => {
  vi.mocked(followRevisionValues).mockReturnValue({
    followProof: "golden-path-databases",
  });
  const composed = await composeGoldenPathDelivery(
    repository,
    runner(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.revision).toBe(sha);
});

test("the values carry no followProof when the proof-revision rule returns none, so the flag-off values are unchanged", async () => {
  vi.mocked(followRevisionValues).mockReturnValue({});
  const composed = await composeGoldenPathDelivery(
    repository,
    runner(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("followProof");
  expect(composed.goldenPathDelivery?.revision).toBe(sha);
});
