import { beforeEach, expect, test, vi, type Mock } from "vitest";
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
import { componentRefusal } from "./app-image-components.js";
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
vi.mock("./app-image-components.js");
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
const repository = {
  root: "/repo",
  environment: { name: "local" },
} as unknown as Repository;
const runner = { run: vi.fn() } as unknown as Runner;
const checkout = "/work/undercurrent";
const request = {
  service: "undercurrent",
  commit,
  frontend,
  bff,
  source: checkout,
};
const source = "github.com/corekraft/undercurrent";
const signingRepository = "github.com/corekraft/kore";
const entry: AppImageService = {
  commit,
  components: {
    frontend: {
      repository: "ghcr.io/corekraft/undercurrent/frontend",
      digest: frontend,
    },
    bff: { repository: "ghcr.io/corekraft/undercurrent/bff", digest: bff },
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: "/repo/infra/environments/local/services/undercurrent.json",
    repository: source,
    signingRepository,
    declaresFrontend: true,
  });
  vi.mocked(trustedAppSubjects).mockReturnValue([subject]);
  vi.mocked(appImageRecord).mockReturnValue(entry);
  vi.mocked(verifyAppImageService).mockResolvedValue("ready");
  vi.mocked(checkAppMigrations).mockResolvedValue(undefined);
  vi.mocked(writeAppImageService).mockResolvedValue({
    version: 1,
    services: { undercurrent: entry },
  });
});

function firstCall(mock: Mock): number {
  const [order] = mock.mock.invocationCallOrder;
  if (order === undefined) {
    throw new Error("the mock was never called, so it has no call order");
  }
  return order;
}

function nothingRead(): void {
  expect(readServiceSourceRepository).not.toHaveBeenCalled();
  expect(verifyAppImageService).not.toHaveBeenCalled();
  expect(writeAppImageService).not.toHaveBeenCalled();
}

test("a lock while golden-path-app-images is off names the flag and writes nothing, before any record or migration is read", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);

  await expect(lockAppImage(runner, repository, request)).rejects.toThrow(
    "golden-path-app-images",
  );
  await expect(lockAppImage(runner, repository, request)).rejects.toThrow(
    "then rerun images lock with --source <folder>",
  );
  expect(featureEnabled).toHaveBeenCalledWith(
    repository.environment,
    "golden-path-app-images",
  );
  nothingRead();
  expect(checkAppMigrations).not.toHaveBeenCalled();
});

test("a lock while app-image-trust is off names the flag and writes nothing, before any subject, record or migration is read", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    (_environment, flag) => flag !== "app-image-trust",
  );

  await expect(lockAppImage(runner, repository, request)).rejects.toThrow(
    "app-image-trust",
  );
  expect(trustedAppSubjects).not.toHaveBeenCalled();
  nothingRead();
  expect(checkAppMigrations).not.toHaveBeenCalled();
});

test("a commit that is not 40 lowercase hex, such as a tag, is refused before any record is read", async () => {
  await expect(
    lockAppImage(runner, repository, { ...request, commit: "v1.2.3" }),
  ).rejects.toThrow(/40 lowercase hex/);
  nothingRead();
});

test("a component value that is not a sha256 digest is refused before any record is read", async () => {
  await expect(
    lockAppImage(runner, repository, { ...request, bff: "latest" }),
  ).rejects.toThrow(/sha256/);
  nothingRead();
});

test("a service name outside [a-z0-9-]+ is refused before any record is read", async () => {
  await expect(
    lockAppImage(runner, repository, {
      ...request,
      service: "../undercurrent",
    }),
  ).rejects.toThrow(/service name/);
  nothingRead();
});

test("a ready verdict builds the image path from repository, verifies the signing identity signingRepository, and writes it", async () => {
  await expect(lockAppImage(runner, repository, request)).resolves.toEqual(
    entry,
  );

  expect(readServiceSourceRepository).toHaveBeenCalledWith(
    "/repo",
    "local",
    "undercurrent",
  );
  expect(trustedAppSubjects).toHaveBeenCalledWith(repository);
  expect(appImageRecord).toHaveBeenCalledWith(source, commit, frontend, bff);
  expect(verifyAppImageService).toHaveBeenCalledWith(
    runner,
    "undercurrent",
    entry,
    signingRepository,
    [subject],
  );
  expect(writeAppImageService).toHaveBeenCalledWith(
    "/repo",
    "local",
    "undercurrent",
    entry,
  );
});

test("a lock with no frontend writes an entry with only the bff digest, and verifies only that", async () => {
  const bffOnly: AppImageService = {
    commit,
    components: { bff: entry.components.bff },
  };
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: "/repo/infra/environments/local/services/undercurrent.json",
    repository: source,
    signingRepository,
    declaresFrontend: false,
  });
  vi.mocked(appImageRecord).mockReturnValue(bffOnly);

  await expect(
    lockAppImage(runner, repository, { ...request, frontend: undefined }),
  ).resolves.toEqual(bffOnly);

  expect(appImageRecord).toHaveBeenCalledWith(source, commit, undefined, bff);
  expect(writeAppImageService).toHaveBeenCalledWith(
    "/repo",
    "local",
    "undercurrent",
    bffOnly,
  );
});

test("a lock with no frontend throws the refusal componentRefusal gives for the record, before any write", async () => {
  vi.mocked(appImageRecord).mockReturnValue({
    commit,
    components: { bff: entry.components.bff },
  });
  vi.mocked(componentRefusal).mockReturnValue(
    "app image lock of undercurrent has no frontend digest, refused by the record",
  );

  await expect(
    lockAppImage(runner, repository, { ...request, frontend: undefined }),
  ).rejects.toThrow(
    "app image lock of undercurrent has no frontend digest, refused by the record",
  );

  expect(verifyAppImageService).not.toHaveBeenCalled();
  expect(writeAppImageService).not.toHaveBeenCalled();
});

test("a migration that is not expand-only stops the lock before any write", async () => {
  vi.mocked(checkAppMigrations).mockRejectedValue(
    new Error(
      "Migrations at commit a is not expand-only: migrations/V4__drop.sql (drops a column)",
    ),
  );

  await expect(lockAppImage(runner, repository, request)).rejects.toThrow(
    "migrations/V4__drop.sql",
  );
  expect(writeAppImageService).not.toHaveBeenCalled();
});

test("a ready verdict checks the migrations at the commit in the source folder, after the verdict", async () => {
  await lockAppImage(runner, repository, request);

  expect(checkAppMigrations).toHaveBeenCalledWith(runner, checkout, commit);
  expect(firstCall(vi.mocked(verifyAppImageService))).toBeLessThan(
    firstCall(vi.mocked(checkAppMigrations)),
  );
  expect(firstCall(vi.mocked(checkAppMigrations))).toBeLessThan(
    firstCall(vi.mocked(writeAppImageService)),
  );
});

test("an app with no migration folder is written with neither migration field", async () => {
  await lockAppImage(runner, repository, request);

  const written = vi.mocked(writeAppImageService).mock.calls[0]?.[3];
  expect(written).not.toHaveProperty("migrations");
  expect(written).not.toHaveProperty("migrationFiles");
});

test("a pass with migrations writes migrations expand-only and the migration files in path order", async () => {
  const migrationFiles = [
    { path: "migrations/V1__add.sql", sha256: "3".repeat(64) },
    { path: "migrations/V2__index.sql", sha256: "4".repeat(64) },
  ];
  vi.mocked(checkAppMigrations).mockResolvedValue({
    migrations: "expand-only",
    migrationFiles,
  });

  await lockAppImage(runner, repository, request);

  expect(writeAppImageService).toHaveBeenCalledWith(
    "/repo",
    "local",
    "undercurrent",
    { ...entry, migrations: "expand-only", migrationFiles },
  );
});

test("an absent verdict writes nothing and fails, so the lock file stays as it was", async () => {
  vi.mocked(verifyAppImageService).mockResolvedValue("absent");

  await expect(lockAppImage(runner, repository, request)).rejects.toThrow(
    /nothing was locked/,
  );
  await expect(lockAppImage(runner, repository, request)).rejects.toThrow(
    "then rerun images lock with --source <folder> and the commit and digests",
  );
  expect(writeAppImageService).not.toHaveBeenCalled();
});

test("a failed verification writes nothing, and its error reaches the caller", async () => {
  vi.mocked(verifyAppImageService).mockRejectedValue(
    new Error("app image service undercurrent is not ready"),
  );

  await expect(lockAppImage(runner, repository, request)).rejects.toThrow(
    "is not ready",
  );
  expect(writeAppImageService).not.toHaveBeenCalled();
});

test("a Service record with no repository stops the lock before any verification or write", async () => {
  vi.mocked(readServiceSourceRepository).mockRejectedValue(
    new Error("Service record has no spec.repository"),
  );

  await expect(lockAppImage(runner, repository, request)).rejects.toThrow(
    "no spec.repository",
  );
  expect(verifyAppImageService).not.toHaveBeenCalled();
  expect(writeAppImageService).not.toHaveBeenCalled();
});
