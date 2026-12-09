import { beforeEach, expect, test, vi } from "vitest";
import { type ApplicationImage, type Repository } from "../config/index.js";
import {
  readAppImageLock,
  readServiceSourceRepository,
  type AppImageLock,
} from "../images/index.js";
import { mergeApplicationImages } from "./golden-path-delivery-app-policy.js";
import { withLockedApplicationImages } from "./golden-path-delivery-app-lock.js";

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
  return {
    root: "/repo",
    applicationImages,
    environment: { name: "local", provider: "k3d", features },
  } as unknown as Repository;
}

const on = {
  "golden-path-app-images": true,
  "suborg-image-policy": true,
};

beforeEach(() => {
  vi.mocked(readAppImageLock).mockResolvedValue(appLock);
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: `/repo/${undercurrentFile}`,
    repository: "github.com/corekraft/undercurrent",
  });
  vi.mocked(mergeApplicationImages).mockReturnValue(merged);
});

test("with golden-path-app-images off, reads no app image lock and returns the repository as it was", async () => {
  const repository = repositoryWith({ "suborg-image-policy": true }, [release]);
  expect(await withLockedApplicationImages(repository)).toBe(repository);
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("with suborg-image-policy off, reads no app image lock and returns the repository as it was", async () => {
  const repository = repositoryWith({ "golden-path-app-images": true }, [
    release,
  ]);
  expect(await withLockedApplicationImages(repository)).toBe(repository);
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("with no app image lock file, returns the repository as it was and reads no Service record", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue(undefined);
  const repository = repositoryWith(on, [release]);
  expect(await withLockedApplicationImages(repository)).toBe(repository);
  expect(readServiceSourceRepository).not.toHaveBeenCalled();
});

test("with a lock for undercurrent, merges one locked entry that holds its Service record, source repository and both digests into the list", async () => {
  const repository = repositoryWith(on, [release]);
  const result = await withLockedApplicationImages(repository);
  expect(readAppImageLock).toHaveBeenCalledWith("/repo", "local");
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

test("with no list yet, merges the locked entry into an empty list", async () => {
  await withLockedApplicationImages(repositoryWith(on));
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
    withLockedApplicationImages(repositoryWith(on, [release])),
  ).rejects.toThrow(
    "has no spec.repository of the form github.com/<owner>/<name>",
  );
  expect(mergeApplicationImages).not.toHaveBeenCalled();
});
