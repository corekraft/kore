import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import {
  readAppImageLock,
  readServiceSourceRepository,
  type AppImageService,
} from "../images/index.js";
import { fakeSigner, identitiesChecked } from "../testing/index.js";
import { applyGoldenPathAppImages } from "./golden-path-delivery-app-images-apply.js";

vi.mock("../images/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../images/index.js")>()),
  readAppImageLock: vi.fn(),
  readServiceSourceRepository: vi.fn(),
}));

const listed =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";
const unlisted =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@b0cf702dce033b19dff40c4dfa73359fc1606c2c";
const issuer = "https://token.actions.githubusercontent.com";

const entry: AppImageService = {
  commit: "a".repeat(40),
  components: {
    frontend: {
      repository: "ghcr.io/corekraft/undercurrent/frontend",
      digest: `sha256:${"1".repeat(64)}`,
    },
    bff: {
      repository: "ghcr.io/corekraft/undercurrent/bff",
      digest: `sha256:${"2".repeat(64)}`,
    },
  },
};

function localRepository(): Repository {
  return {
    root: "/repo",
    environment: {
      name: "local",
      provider: "k3d",
      features: { "golden-path-app-images": true, "app-image-trust": true },
    },
    imageTrustValues: {
      trust: {
        type: "key",
        mode: "enforce",
        keyRef: { name: "kore-local-signing-pub", namespace: "cosign-system" },
      },
      appSigners: { trust: { type: "keyless", issuer, subjects: [listed] } },
    },
  } as unknown as Repository;
}

beforeEach(() => {
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: { undercurrent: entry },
  });
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: "record.yaml",
    repository: "github.com/corekraft/undercurrent",
    signingRepository: "github.com/corekraft/kore",
    declaresFrontend: true,
  });
});

test("the delivery refuses a locked image that a signer the local list does not name signed", async () => {
  const { runner, run } = fakeSigner(unlisted);

  await expect(
    applyGoldenPathAppImages(localRepository(), runner),
  ).rejects.toThrow(/is not ready, so it cannot be deployed/);
  expect(identitiesChecked(run)).toEqual([listed]);
});

test("the same delivery accepts a locked image that the listed signer signed", async () => {
  const { runner } = fakeSigner(listed);

  await expect(
    applyGoldenPathAppImages(localRepository(), runner),
  ).resolves.toBeDefined();
});
