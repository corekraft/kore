import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  platformPlan,
  registryPlan,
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
vi.mock("./kore-repository.js");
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
    features: { "app-delivery": true },
  },
};
const lock = {
  version: 1,
  authorizedSigners: ["s"],
  entries: {
    "static-frontend": {
      image: "ghcr.io/o/fe",
      digest: digest("1"),
      signer: "s",
    },
    "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2"), signer: "s" },
  },
};
const preview = {
  suborg: "pay",
  service: "auth",
  flag: "auth.new-checkout",
  components: {
    frontend: {
      digest: digest("3"),
      attestation: `ghcr.io/o/fe@${digest("3")}`,
    },
  },
};

const runner = fakeRunner().runner;

beforeEach(() => {
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery" }),
  ]);
  vi.mocked(gatewayClassName).mockReturnValue("agentgateway");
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
  vi.mocked(koreRepositoryURL).mockResolvedValue(
    "https://github.com/corekraft/kore.git",
  );
  vi.mocked(git).mockResolvedValue(sha);
});

test("with app-delivery on a preview passes its suborg, service, flag and candidate components to the values", async () => {
  const composed = await composeGoldenPathDelivery(
    repository,
    runner,
    "template.lock.json",
    preview,
  );
  expect(composed.goldenPathDelivery?.preview).toEqual(preview);
});

test("with app-delivery off a preview is not passed, so the values carry no preview", async () => {
  const dark = {
    ...repository,
    environment: { ...repository.environment, features: {} },
  };
  const composed = await composeGoldenPathDelivery(
    dark,
    runner,
    "template.lock.json",
    preview,
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("preview");
});

test("with app-delivery on and no preview the values carry no preview, so the real namespace's Application is unchanged", async () => {
  const composed = await composeGoldenPathDelivery(
    repository,
    runner,
    "template.lock.json",
  );
  expect(composed.goldenPathDelivery).not.toHaveProperty("preview");
});

test("a preview component whose digest is a tag is refused naming the component, before git is asked", async () => {
  const tagged = {
    ...preview,
    components: {
      frontend: {
        digest: "latest",
        attestation: `ghcr.io/o/fe@${digest("3")}`,
      },
    },
  };
  await expect(
    composeGoldenPathDelivery(repository, runner, "template.lock.json", tagged),
  ).rejects.toThrow(
    "preview frontend digest must be sha256:<64 hex>, never a tag; name the candidate's signed digest",
  );
  expect(git).not.toHaveBeenCalled();
});
