import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  committedEnvironment,
  helmInstalledComponents,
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
vi.mock("./kore-repository.js");
vi.mock("./golden-path-delivery-database-claims.js");

const digest = (c: string) => `sha256:${c.repeat(64)}`;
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
const base = fakeRepository();
const nightly = {
  ...base,
  environment: { ...base.environment, name: "nightly" },
};
const runner = fakeRunner().runner;

beforeEach(() => {
  vi.mocked(helmInstalledComponents).mockReturnValue([
    fakeComponent({ name: "kore-golden-path-delivery" }),
  ]);
  vi.mocked(platformPlan).mockReturnValue({
    domain: "kore.internal",
    organizationId: "platform",
  });
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(lock));
  vi.mocked(koreRepositoryURL).mockResolvedValue(
    "https://github.com/corekraft/kore.git",
  );
  vi.mocked(git).mockResolvedValue("a".repeat(40));
});

test("the ApplicationSet names the committed environment the overlay stands for, so Argo CD reads that environment's records from git and deploys into its namespaces", async () => {
  vi.mocked(committedEnvironment).mockReturnValue("local");
  const composed = await composeGoldenPathDelivery(
    nightly,
    runner,
    "template.lock.json",
  );
  expect(committedEnvironment).toHaveBeenCalledWith(nightly.environment);
  expect(composed.goldenPathDelivery?.environment).toBe("local");
});
