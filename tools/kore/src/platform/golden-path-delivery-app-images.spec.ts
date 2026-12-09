import { readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import {
  gatewayClassName,
  helmInstalledComponents,
  isLocalProvider,
  keycloakHostname,
  platformPlan,
  type ApplicationImage,
  type Repository,
} from "../config/index.js";
import { readAppImageLock, type AppImageLock } from "../images/index.js";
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
vi.mock("../images/index.js");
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
const appLock: AppImageLock = {
  version: 1,
  services: {
    undercurrent: {
      commit: sha,
      components: {
        frontend: {
          repository: "ghcr.io/corekraft/undercurrent/frontend",
          digest: digest("3"),
        },
        bff: {
          repository: "ghcr.io/corekraft/undercurrent/bff",
          digest: digest("4"),
        },
      },
    },
  },
};
const appImagesOn: Repository = {
  ...repository,
  environment: {
    ...repository.environment,
    features: { "golden-path-app-images": true },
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
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(readAppImageLock).mockResolvedValue(appLock);
});

test("composes the list that the app lock step returns as applicationImages", async () => {
  const locked = { ...repository, applicationImages: [release] };
  vi.mocked(withLockedApplicationImages).mockResolvedValue(locked);
  const composed = await compose(repository);
  expect(withLockedApplicationImages).toHaveBeenCalledWith(
    repository,
    undefined,
  );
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

test("with golden-path-app-images on, delivers each locked component as its repository and digest", async () => {
  vi.mocked(withLockedApplicationImages).mockImplementation(
    async (repo) => repo,
  );
  const composed = await compose(appImagesOn);
  expect(composed.goldenPathDelivery?.appImages).toEqual({
    undercurrent: {
      frontend: `ghcr.io/corekraft/undercurrent/frontend@${digest("3")}`,
      bff: `ghcr.io/corekraft/undercurrent/bff@${digest("4")}`,
    },
  });
});

test("with golden-path-app-images on, reads the app image lock one time and gives it to the app lock step", async () => {
  await compose(appImagesOn);
  expect(readAppImageLock).toHaveBeenCalledTimes(1);
  expect(readAppImageLock).toHaveBeenCalledWith("/repo", "local");
  expect(withLockedApplicationImages).toHaveBeenCalledWith(
    appImagesOn,
    appLock,
  );
});

test("with golden-path-app-images off, reads no app image lock and delivers no appImages", async () => {
  const composed = await compose(repository);
  expect(readAppImageLock).not.toHaveBeenCalled();
  expect(composed.goldenPathDelivery).not.toHaveProperty("appImages");
});

test("with golden-path-app-images on and no app image lock, delivers no appImages and writes one warning", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue(undefined);
  const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const composed = await compose(appImagesOn);
  expect(composed.goldenPathDelivery).not.toHaveProperty("appImages");
  expect(write).toHaveBeenCalledTimes(1);
  const warning = String(write.mock.calls[0]?.[0]);
  expect(warning.startsWith("warning: ")).toBe(true);
  expect(warning).toContain("kore images lock");
  write.mockRestore();
});

test("with golden-path-app-images on and a lock with no services, delivers no appImages and writes nothing", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue({ version: 1, services: {} });
  const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  const composed = await compose(appImagesOn);
  expect(composed.goldenPathDelivery).not.toHaveProperty("appImages");
  expect(write).not.toHaveBeenCalled();
  write.mockRestore();
});

test("with golden-path-app-images on and an environment that is not local, refuses with the flag's name and reads no lock", async () => {
  vi.mocked(isLocalProvider).mockReturnValue(false);
  await expect(compose(appImagesOn)).rejects.toThrow("golden-path-app-images");
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("with golden-path-app-images on, refuses when the app image lock is malformed", async () => {
  vi.mocked(readAppImageLock).mockRejectedValue(
    new Error("app image lock is not valid JSON"),
  );
  await expect(compose(appImagesOn)).rejects.toThrow(
    "app image lock is not valid JSON",
  );
});
