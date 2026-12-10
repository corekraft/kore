import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  keycloakHostname,
  platformPlan,
  type ApplicationImage,
  type Repository,
} from "../config/index.js";
import type { AppImageLock } from "../images/index.js";
import {
  appImageValues,
  composeAppImageLock,
} from "./golden-path-delivery-app-references.js";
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
  },
};
const templateLock = {
  entries: {
    "static-frontend": { image: "ghcr.io/o/fe", digest: digest("1") },
    "kotlin-bff": { image: "ghcr.io/o/bff", digest: digest("2") },
  },
};
const release: ApplicationImage = {
  service: "undercurrent",
  file: "infra/environments/local/services/undercurrent.json",
  repository: "github.com/corekraft/undercurrent",
  digests: [digest("3")],
};
const appLock: AppImageLock = { version: 1, services: {} };
const appImages = {
  undercurrent: {
    frontend: `ghcr.io/corekraft/undercurrent/frontend@${digest("3")}`,
    bff: `ghcr.io/corekraft/undercurrent/bff@${digest("4")}`,
  },
};

function compose(repo: Repository) {
  return composeGoldenPathDelivery(
    repo,
    fakeRunner().runner,
    "template.lock.json",
  );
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
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(templateLock));
  vi.mocked(withLockedApplicationImages).mockImplementation(
    async (repo) => repo,
  );
  vi.mocked(composeAppImageLock).mockResolvedValue(appLock);
  vi.mocked(appImageValues).mockReturnValue({ appImages });
});

test("composes the list that the app lock step returns as applicationImages", async () => {
  const locked = { ...repository, applicationImages: [release] };
  vi.mocked(withLockedApplicationImages).mockResolvedValue(locked);
  const composed = await compose(repository);
  expect(withLockedApplicationImages).toHaveBeenCalledWith(repository, appLock);
  expect(composed.applicationImages).toEqual([release]);
});

test("keeps the repository's list when the app lock step changes nothing", async () => {
  const composed = await compose({
    ...repository,
    applicationImages: [release],
  });
  expect(composed.applicationImages).toEqual([release]);
});

test("refuses before any change when the app lock step refuses", async () => {
  vi.mocked(withLockedApplicationImages).mockRejectedValue(
    new Error(
      "Service record infra/environments/local/services/undercurrent.json has no spec.repository of the form github.com/<owner>/<name>",
    ),
  );
  await expect(compose(repository)).rejects.toThrow(
    "has no spec.repository of the form github.com/<owner>/<name>",
  );
});

test("reads the app image lock once and gives it to the app lock step and to the app image values", async () => {
  await compose(repository);
  expect(composeAppImageLock).toHaveBeenCalledTimes(1);
  expect(composeAppImageLock).toHaveBeenCalledWith(repository);
  expect(withLockedApplicationImages).toHaveBeenCalledWith(repository, appLock);
  expect(appImageValues).toHaveBeenCalledWith(appLock);
});

test("delivers the app images that the app image values give", async () => {
  const composed = await compose(repository);
  expect(composed.goldenPathDelivery?.appImages).toEqual(appImages);
});

test("delivers no app images when the app image values give none", async () => {
  vi.mocked(appImageValues).mockReturnValue({});
  const composed = await compose(repository);
  expect(composed.goldenPathDelivery).not.toHaveProperty("appImages");
});

test("refuses before the app lock step runs when the app image lock refuses", async () => {
  vi.mocked(composeAppImageLock).mockRejectedValue(
    new Error("golden-path-app-images is on in environment local"),
  );
  await expect(compose(repository)).rejects.toThrow(
    "golden-path-app-images is on in environment local",
  );
  expect(withLockedApplicationImages).not.toHaveBeenCalled();
});
