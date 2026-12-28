import { beforeEach, expect, test, vi } from "vitest";
import { type ApplicationImage, type Repository } from "../config/index.js";
import {
  readServiceSourceRepository,
  type AppImageLock,
} from "../images/index.js";
import { withLockedApplicationImages } from "./golden-path-delivery-app-lock.js";
import { mergeApplicationImages } from "./golden-path-delivery-app-policy.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("./golden-path-delivery-app-policy.js");

const digest = (c: string) => `sha256:${c.repeat(64)}`;
const undercurrentFile = "infra/environments/local/services/undercurrent.json";
const release: ApplicationImage = {
  service: "undercurrent",
  file: undercurrentFile,
  repository: "github.com/corekraft/undercurrent",
  digests: [digest("3")],
};
const appLock: AppImageLock = {
  version: 1,
  services: {
    undercurrent: {
      commit: "a".repeat(40),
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
const merged: ApplicationImage[] = [
  { ...release, digests: [digest("3"), digest("4")] },
];

function repositoryWith(
  features: Record<string, boolean>,
  applicationImages?: ApplicationImage[],
): Repository {
  return { ...fakeRepository({ features }), applicationImages };
}

const on = {
  "golden-path-app-images": true,
  "suborg-image-policy": true,
};

beforeEach(() => {
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: `/repo/${undercurrentFile}`,
    repository: "github.com/corekraft/undercurrent",
    signingRepository: "github.com/corekraft/kore",
    declaresFrontend: true,
  });
  vi.mocked(mergeApplicationImages).mockReturnValue(merged);
});

test("with golden-path-app-images off, returns the repository as it was", async () => {
  const repository = repositoryWith({ "suborg-image-policy": true }, [release]);
  expect(await withLockedApplicationImages(repository, appLock)).toBe(
    repository,
  );
  expect(readServiceSourceRepository).not.toHaveBeenCalled();
});

test("with suborg-image-policy off, returns the repository as it was", async () => {
  const repository = repositoryWith({ "golden-path-app-images": true }, [
    release,
  ]);
  expect(await withLockedApplicationImages(repository, appLock)).toBe(
    repository,
  );
  expect(readServiceSourceRepository).not.toHaveBeenCalled();
});

test("with no app image lock, returns the repository as it was and reads no Service record", async () => {
  const repository = repositoryWith(on, [release]);
  expect(await withLockedApplicationImages(repository, undefined)).toBe(
    repository,
  );
  expect(readServiceSourceRepository).not.toHaveBeenCalled();
});

test("with a lock for undercurrent, merges one locked entry that holds its Service record, source repository and both digests into the list", async () => {
  const repository = repositoryWith(on, [release]);
  const result = await withLockedApplicationImages(repository, appLock);
  expect(readServiceSourceRepository).toHaveBeenCalledWith(
    "/repo",
    "local",
    "undercurrent",
  );
  expect(mergeApplicationImages).toHaveBeenCalledWith(
    [release],
    [
      {
        service: "undercurrent",
        file: undercurrentFile,
        repository: "github.com/corekraft/undercurrent",
        digests: [digest("3"), digest("4")],
      },
    ],
  );
  expect(result.applicationImages).toEqual(merged);
});

test("a locked service with only a bff component gives the list only its bff digest, with no undefined entry", async () => {
  const bffOnlyLock: AppImageLock = {
    version: 1,
    services: {
      undercurrent: {
        commit: "a".repeat(40),
        components: {
          bff: {
            repository: "ghcr.io/corekraft/undercurrent/bff",
            digest: digest("4"),
          },
        },
      },
    },
  };
  await withLockedApplicationImages(repositoryWith(on, [release]), bffOnlyLock);
  expect(mergeApplicationImages).toHaveBeenCalledWith(
    [release],
    [
      expect.objectContaining({
        service: "undercurrent",
        digests: [digest("4")],
      }),
    ],
  );
});

test("with no list yet, merges the locked entry into an empty list", async () => {
  await withLockedApplicationImages(repositoryWith(on), appLock);
  expect(mergeApplicationImages).toHaveBeenCalledWith(
    [],
    [expect.objectContaining({ service: "undercurrent" })],
  );
});

test("refuses a locked service whose Service record has no source repository, and merges nothing", async () => {
  vi.mocked(readServiceSourceRepository).mockRejectedValue(
    new Error(
      "Service record infra/environments/local/services/undercurrent.json has no spec.repository of the form github.com/<owner>/<name>",
    ),
  );
  await expect(
    withLockedApplicationImages(repositoryWith(on, [release]), appLock),
  ).rejects.toThrow(
    "has no spec.repository of the form github.com/<owner>/<name>",
  );
  expect(mergeApplicationImages).not.toHaveBeenCalled();
});
