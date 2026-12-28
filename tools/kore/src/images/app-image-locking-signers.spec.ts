import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { writeAppImageService } from "./app-image-lock.js";
import { lockAppImage } from "./app-image-locking.js";
import { checkAppMigrations } from "./app-image-migrations.js";
import { fakeSigner, identitiesChecked } from "../testing/index.js";
import { fakeRepository } from "./images-support.js";
import { readServiceSourceRepository } from "./service-source-repository.js";

vi.mock("./app-image-lock.js");
vi.mock("./app-image-migrations.js");
vi.mock("./service-source-repository.js");

const listed =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";
const unlisted =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@b0cf702dce033b19dff40c4dfa73359fc1606c2c";
const issuer = "https://token.actions.githubusercontent.com";
const commit = "a".repeat(40);
const request = {
  service: "undercurrent",
  commit,
  frontend: `sha256:${"1".repeat(64)}`,
  bff: `sha256:${"2".repeat(64)}`,
  source: "/work/undercurrent",
};

function localRepository(): Repository {
  return {
    ...fakeRepository({
      name: "local",
      provider: "k3d",
      features: { "golden-path-app-images": true, "app-image-trust": true },
    }),
    imageTrustValues: {
      trust: {
        type: "key",
        mode: "enforce",
        keyRef: { name: "kore-local-signing-pub", namespace: "cosign-system" },
      },
      appSigners: { trust: { type: "keyless", issuer, subjects: [listed] } },
    },
  } as Repository;
}

beforeEach(() => {
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: "record.yaml",
    repository: "github.com/corekraft/undercurrent",
    signingRepository: "github.com/corekraft/kore",
    declaresFrontend: true,
  });
});

test("the lock refuses an image that a signer the local list does not name signed, and writes nothing", async () => {
  const { runner, run } = fakeSigner(unlisted);

  await expect(
    lockAppImage(runner, localRepository(), request),
  ).rejects.toThrow(/is not ready, so it cannot be deployed/);
  expect(identitiesChecked(run)).toEqual([listed]);
  expect(writeAppImageService).not.toHaveBeenCalled();
  expect(checkAppMigrations).not.toHaveBeenCalled();
});

test("the same lock accepts an image that the listed signer signed", async () => {
  const { runner } = fakeSigner(listed);

  await expect(
    lockAppImage(runner, localRepository(), request),
  ).resolves.toMatchObject({ commit });
  expect(writeAppImageService).toHaveBeenCalled();
});
