import { beforeEach, expect, test, vi } from "vitest";
import {
  featureEnabled,
  trustedAppSubjects,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  writeAppImageService,
  type AppImageService,
} from "./app-image-lock.js";
import { checkAppMigrations } from "./app-image-migrations.js";
import { appImageRecord } from "./app-image-record.js";
import { lockAppImage } from "./app-image-locking.js";
import { verifyAppImageService } from "./app-image-verify.js";
import { readServiceSourceRepository } from "./service-source-repository.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
  trustedAppSubjects: vi.fn(),
}));
vi.mock("./app-image-lock.js");
vi.mock("./app-image-migrations.js");
vi.mock("./app-image-record.js");
vi.mock("./app-image-verify.js");
vi.mock("./service-source-repository.js");

const subject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@" +
  "b".repeat(40);
const commit = "a".repeat(40);
const frontend = `sha256:${"1".repeat(64)}`;
const bff = `sha256:${"2".repeat(64)}`;
const recordFile = "/repo/infra/environments/local/services/undercurrent.json";
const repository = {
  root: "/repo",
  environment: { name: "local" },
} as unknown as Repository;
const runner = { run: vi.fn() } as unknown as Runner;
const bffOnly: AppImageService = {
  commit,
  components: {
    bff: { repository: "ghcr.io/corekraft/undercurrent/bff", digest: bff },
  },
};
const twoImages: AppImageService = {
  commit,
  components: {
    frontend: {
      repository: "ghcr.io/corekraft/undercurrent/frontend",
      digest: frontend,
    },
    bff: { repository: "ghcr.io/corekraft/undercurrent/bff", digest: bff },
  },
};

function declaring(declaresFrontend: boolean): void {
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: recordFile,
    repository: "github.com/corekraft/undercurrent",
    signingRepository: "github.com/corekraft/kore",
    declaresFrontend,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(trustedAppSubjects).mockReturnValue([subject]);
  vi.mocked(verifyAppImageService).mockResolvedValue("ready");
  vi.mocked(checkAppMigrations).mockResolvedValue(undefined);
  vi.mocked(writeAppImageService).mockResolvedValue({
    version: 1,
    services: {},
  });
});

test("a bff-only lock is refused for a record that has no components block or names frontend, naming the record file and the frontend fix, before any verification or write", async () => {
  declaring(true);
  vi.mocked(appImageRecord).mockReturnValue(bffOnly);

  await expect(
    lockAppImage(runner, repository, {
      service: "undercurrent",
      commit,
      bff,
      source: "/work/undercurrent",
    }),
  ).rejects.toThrow(
    `${recordFile} needs a frontend, because it has no spec.components block or names frontend in it. To fix: if the service has no frontend, name only bff in spec.components in ${recordFile}, then rerun images lock; if it has one, rerun images lock with the frontend digest the platform workflow pushed`,
  );

  expect(verifyAppImageService).not.toHaveBeenCalled();
  expect(writeAppImageService).not.toHaveBeenCalled();
});

test("a frontend digest is refused for a record that names bff and no frontend, naming the record file and the fix, and nothing is written", async () => {
  declaring(false);
  vi.mocked(appImageRecord).mockReturnValue(twoImages);

  await expect(
    lockAppImage(runner, repository, {
      service: "undercurrent",
      commit,
      frontend,
      bff,
      source: "/work/undercurrent",
    }),
  ).rejects.toThrow(
    `${recordFile} names bff and no frontend. To fix: remove --frontend and rerun images lock; or, if the service has a frontend, add frontend to spec.components in ${recordFile} first`,
  );

  expect(verifyAppImageService).not.toHaveBeenCalled();
  expect(writeAppImageService).not.toHaveBeenCalled();
});

test("a bff-only lock is written for a record that names bff and no frontend, and verifies only the bff", async () => {
  declaring(false);
  vi.mocked(appImageRecord).mockReturnValue(bffOnly);

  await expect(
    lockAppImage(runner, repository, {
      service: "undercurrent",
      commit,
      bff,
      source: "/work/undercurrent",
    }),
  ).resolves.toEqual(bffOnly);

  expect(writeAppImageService).toHaveBeenCalledWith(
    "/repo",
    "local",
    "undercurrent",
    bffOnly,
  );
});
