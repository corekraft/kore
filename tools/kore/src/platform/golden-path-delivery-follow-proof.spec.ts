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
vi.mock("./golden-path-delivery-derived.js", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("./golden-path-delivery-derived.js")
  >()),
  derivedValues: vi.fn(),
  migrationHookValues: vi.fn(),
  recordOrganizationHostValues: vi.fn(),
}));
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

function withProofFlag(
  on: boolean,
  proofFlag: string | undefined,
  followMain = false,
) {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      name: "nonprod",
      ...(proofFlag === undefined ? {} : { goldenPathProofFlag: proofFlag }),
      features: {
        "golden-path-follow-proof": on,
        "golden-path-follow-main": followMain,
      },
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

test("with golden-path-follow-proof on the values carry followProof, the flag name from the nonprod overlay, so the sync follows the proof branch", async () => {
  const composed = await composeGoldenPathDelivery(
    withProofFlag(true, "golden-path-databases"),
    runner(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.followProof).toBe(
    "golden-path-databases",
  );
});

test("with golden-path-follow-proof on the values keep the checked-out commit as the revision, so the records are read at that commit", async () => {
  const composed = await composeGoldenPathDelivery(
    withProofFlag(true, "golden-path-databases"),
    runner(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery?.revision).toBe(sha);
});

test("with golden-path-follow-proof off the values carry no followProof, so the flag-off values are unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    withProofFlag(false, "golden-path-databases"),
    runner(),
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("followProof");
  expect(composed.goldenPathDelivery?.revision).toBe(sha);
});

test("with golden-path-follow-proof on and no goldenPathProofFlag in the overlay, composition refuses and names the overlay key to add", async () => {
  await expect(
    composeGoldenPathDelivery(
      withProofFlag(true, undefined),
      runner(),
      "template.lock.json",
    ),
  ).rejects.toThrow(
    'golden-path-follow-proof is on in nonprod but goldenPathProofFlag is not set; add "goldenPathProofFlag": "<flag name>" to the nonprod overlay, or turn golden-path-follow-proof off',
  );
});

test("with golden-path-follow-proof on and a goldenPathProofFlag that is not a flag name, composition refuses and names the pattern", async () => {
  await expect(
    composeGoldenPathDelivery(
      withProofFlag(true, "Golden_Path"),
      runner(),
      "template.lock.json",
    ),
  ).rejects.toThrow(
    "goldenPathProofFlag Golden_Path must be lowercase letters, digits and hyphens, starting with a letter",
  );
});

test("with golden-path-follow-main and golden-path-follow-proof both on, composition refuses, since the revision can follow one branch", async () => {
  await expect(
    composeGoldenPathDelivery(
      withProofFlag(true, "golden-path-databases", true),
      runner(),
      "template.lock.json",
    ),
  ).rejects.toThrow(
    "golden-path-follow-main and golden-path-follow-proof are both on; the revision can follow one branch, so turn one of them off",
  );
});
