import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import { readAppImageLock, type AppImageService } from "./app-image-lock.js";
import { copyAppImageService } from "./app-image-copy.js";
import { appImageReference } from "./app-image-reference.js";
import { fakeSigner, identitiesChecked } from "../testing/index.js";
import { fakeRepository } from "./images-support.js";
import { tailnetForwardApplies } from "./registry.js";
import { readServiceSourceRepository } from "./service-source-repository.js";

vi.mock("./app-image-lock.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./app-image-lock.js")>()),
  readAppImageLock: vi.fn(),
}));
vi.mock("./app-image-component-copy.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./app-image-component-copy.js")>()),
  copyAppImageComponent: vi.fn(async () => true),
}));
vi.mock("./app-image-reference.js");
vi.mock("./image-copy-env.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./image-copy-env.js")>()),
  ghcrLogin: vi.fn(async () => ({ token: "token" })),
  withCopyEnvironment: vi.fn(
    async (
      _credentials: unknown,
      _ca: unknown,
      _roots: unknown,
      action: (environment: {
        env: object;
        caFile: string;
      }) => Promise<unknown>,
    ) => action({ env: {}, caFile: "/ca.pem" }),
  ),
}));
vi.mock("./registry.js");
vi.mock("./registry-auth.js");
vi.mock("./registry-tls.js");
vi.mock("./service-source-repository.js");

const service = "undercurrent";
const listed =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";
const unlisted =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@b0cf702dce033b19dff40c4dfa73359fc1606c2c";
const release =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/v0.4.0";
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

function managedRepository(): Repository {
  return {
    ...fakeRepository({
      name: "managed-example",
      provider: "managed",
      features: {
        "registry-tailnet-forward": true,
        "app-image-trust": true,
      },
    }),
    imageTrustValues: {
      trust: {
        type: "keyless",
        mode: "warn",
        issuer,
        subjects: [release],
        appSubjects: [listed],
      },
    },
  } as Repository;
}

beforeEach(() => {
  vi.mocked(tailnetForwardApplies).mockReturnValue(true);
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: { [service]: entry },
  });
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: "record.yaml",
    repository: "github.com/corekraft/undercurrent",
    signingRepository: "github.com/corekraft/kore",
    declaresFrontend: true,
  });
  vi.mocked(appImageReference).mockReturnValue("reference");
});

test("the copy refuses an image that a signer the managed list does not name signed, and says the copy did not pass the check", async () => {
  const { runner, run } = fakeSigner(unlisted);

  await expect(
    copyAppImageService(managedRepository(), runner, service),
  ).rejects.toThrow(/did not pass the check/);
  expect(identitiesChecked(run)).toEqual([listed]);
});

test("the same copy accepts an image that the listed signer signed", async () => {
  const { runner } = fakeSigner(listed);

  await expect(
    copyAppImageService(managedRepository(), runner, service),
  ).resolves.toMatchObject({ service });
});
