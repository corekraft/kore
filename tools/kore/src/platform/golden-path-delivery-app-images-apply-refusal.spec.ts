import { beforeEach, expect, test, vi } from "vitest";
import { trustedAppSubjects, type Repository } from "../config/index.js";
import {
  readAppImageLock,
  readServiceSourceRepository,
  verifyAppImageService,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { applyGoldenPathAppImages } from "./golden-path-delivery-app-images-apply.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../images/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../images/index.js")>()),
  readAppImageLock: vi.fn(),
  readServiceSourceRepository: vi.fn(),
  verifyAppImageService: vi.fn(),
}));

const sha = "a".repeat(40);
const digest = (c: string) => `sha256:${c.repeat(64)}`;

const repository = fakeRepository({
  name: "local",
  features: { "golden-path-app-images": true, "app-image-trust": true },
}) as unknown as Repository;
const runner = { run: vi.fn() } as unknown as Runner;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(trustedAppSubjects).mockReturnValue([]);
});

test("refuses a locked service with only a bff image when its record declares a frontend, and verifies nothing", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: {
      ledger: {
        commit: sha,
        components: {
          bff: {
            repository: "ghcr.io/corekraft/ledger/bff",
            digest: digest("4"),
          },
        },
      },
    },
  });
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: "/repo/services/ledger.yaml",
    repository: "github.com/corekraft/ledger",
    signingRepository: "github.com/corekraft/kore",
    declaresFrontend: true,
  });

  await expect(applyGoldenPathAppImages(repository, runner)).rejects.toThrow(
    "app image lock of ledger has no frontend digest, but its Service record /repo/services/ledger.yaml needs a frontend",
  );
  expect(verifyAppImageService).not.toHaveBeenCalled();
});
