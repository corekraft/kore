import { beforeEach, expect, test, vi, type MockInstance } from "vitest";
import { trustedAppSubjects, type Repository } from "../config/index.js";
import {
  componentRefusal,
  readAppImageLock,
  readServiceSourceRepository,
  verifyAppImageService,
  type AppImageLock,
} from "../images/index.js";
import type { Runner } from "../runtime/index.js";
import { applyGoldenPathAppImages } from "./golden-path-delivery-app-images-apply.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../images/index.js");

const subject =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@" +
  "b".repeat(40);
const sha = "a".repeat(40);
const digest = (c: string) => `sha256:${c.repeat(64)}`;

function lockService(name: string) {
  return {
    commit: sha,
    components: {
      frontend: {
        repository: `ghcr.io/corekraft/${name}/frontend`,
        digest: digest("3"),
      },
      bff: {
        repository: `ghcr.io/corekraft/${name}/bff`,
        digest: digest("4"),
      },
    },
  };
}

const lock: AppImageLock = {
  version: 1,
  services: {
    undercurrent: lockService("undercurrent"),
    ledger: lockService("ledger"),
  },
};

function appImagesFor(names: string[], frontendDigit = "3") {
  return Object.fromEntries(
    names.map((name) => [
      name,
      {
        frontend: `ghcr.io/corekraft/${name}/frontend@${digest(frontendDigit)}`,
        bff: `ghcr.io/corekraft/${name}/bff@${digest("4")}`,
      },
    ]),
  );
}

function repositoryWith(
  features: Record<string, boolean>,
  names: string[] = ["undercurrent", "ledger"],
): Repository {
  return {
    ...fakeRepository({ name: "local", features }),
    goldenPathDelivery: { appImages: appImagesFor(names) },
  } as unknown as Repository;
}

const flagsOn = {
  "golden-path-app-images": true,
  "app-image-trust": true,
};

function declaringBffOnly(bffOnlyService: string): void {
  vi.mocked(readServiceSourceRepository).mockImplementation(
    async (_root, _environment, service) => ({
      file: `/repo/services/${service}.yaml`,
      repository: `github.com/corekraft/${service}`,
      signingRepository: "github.com/corekraft/kore",
      declaresFrontend: service !== bffOnlyService,
    }),
  );
}

const run = vi.fn();
const runner = { run } as unknown as Runner;
let stderr: MockInstance<typeof process.stderr.write>;

beforeEach(async () => {
  const actual =
    await vi.importActual<typeof import("../images/index.js")>(
      "../images/index.js",
    );
  vi.mocked(componentRefusal).mockImplementation(actual.componentRefusal);
  vi.mocked(readAppImageLock).mockResolvedValue(lock);
  vi.mocked(trustedAppSubjects).mockReturnValue([subject]);
  vi.mocked(readServiceSourceRepository).mockImplementation(
    async (_root, _environment, service) => ({
      file: `/repo/services/${service}.yaml`,
      repository: `github.com/corekraft/${service}`,
      signingRepository: "github.com/corekraft/kore",
      declaresFrontend: true,
    }),
  );
  vi.mocked(verifyAppImageService).mockResolvedValue("ready");
  stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
});

test("with golden-path-app-images off, returns the same repository, reads no lock and runs nothing", async () => {
  const repository = repositoryWith({});

  await expect(applyGoldenPathAppImages(repository, runner)).resolves.toBe(
    repository,
  );
  expect(readAppImageLock).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("with no app image lock, removes appImages, warns naming kore images lock, and does not throw", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue(undefined);

  const result = await applyGoldenPathAppImages(
    repositoryWith(flagsOn),
    runner,
  );

  expect(result).not.toHaveProperty("goldenPathDelivery.appImages");
  expect(stderr).toHaveBeenCalledTimes(1);
  expect(vi.mocked(stderr).mock.calls[0]?.[0]).toContain("kore images lock");
  expect(run).not.toHaveBeenCalled();
});

test("with app-image-trust off and a lock with services, throws naming app-image-trust and verifies nothing", async () => {
  const repository = repositoryWith({
    "golden-path-app-images": true,
    "app-image-trust": false,
  });

  await expect(applyGoldenPathAppImages(repository, runner)).rejects.toThrow(
    /app-image-trust/,
  );
  await expect(applyGoldenPathAppImages(repository, runner)).rejects.toThrow(
    /golden-path-app-images/,
  );
  expect(verifyAppImageService).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("builds appImages from the lock it verified, when the lock changed since appImages was written", async () => {
  const repository = {
    ...fakeRepository({ name: "local", features: flagsOn }),
    goldenPathDelivery: {
      appImages: appImagesFor(["undercurrent", "retired"], "9"),
    },
  } as unknown as Repository;

  const result = await applyGoldenPathAppImages(repository, runner);

  expect(result.goldenPathDelivery?.appImages).toEqual(
    appImagesFor(["undercurrent", "ledger"]),
  );
});

test("drops a service whose verdict is absent, warns naming it, and keeps a ready service", async () => {
  vi.mocked(verifyAppImageService).mockImplementation(
    async (_runner, service) => (service === "ledger" ? "absent" : "ready"),
  );

  const result = await applyGoldenPathAppImages(
    repositoryWith(flagsOn),
    runner,
  );

  expect(Object.keys(result.goldenPathDelivery?.appImages ?? {})).toEqual([
    "undercurrent",
  ]);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining("ledger"));
});

test("removes the appImages key when every service is absent, and warns naming each one", async () => {
  vi.mocked(verifyAppImageService).mockResolvedValue("absent");

  const result = await applyGoldenPathAppImages(
    repositoryWith(flagsOn),
    runner,
  );

  expect(result).not.toHaveProperty("goldenPathDelivery.appImages");
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining("undercurrent"));
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining("ledger"));
});

test("a service whose lock has only a bff image gets its locked bff image and no frontend image in appImages", async () => {
  declaringBffOnly("ledger");
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: {
      undercurrent: lockService("undercurrent"),
      ledger: {
        commit: sha,
        components: { bff: lockService("ledger").components.bff },
      },
    },
  });

  const result = await applyGoldenPathAppImages(
    repositoryWith(flagsOn),
    runner,
  );

  expect(result.goldenPathDelivery?.appImages?.ledger).toEqual({
    bff: `ghcr.io/corekraft/ledger/bff@${digest("4")}`,
  });
  expect(result.goldenPathDelivery?.appImages?.undercurrent).toEqual({
    frontend: `ghcr.io/corekraft/undercurrent/frontend@${digest("3")}`,
    bff: `ghcr.io/corekraft/undercurrent/bff@${digest("4")}`,
  });
});

test("stops the delivery when a locked service has a frontend digest and its record names bff and no frontend, naming the record file", async () => {
  declaringBffOnly("ledger");

  await expect(
    applyGoldenPathAppImages(repositoryWith(flagsOn), runner),
  ).rejects.toThrow(
    "/repo/services/ledger.yaml names bff and no frontend. To fix: remove --frontend and rerun images lock; or, if the service has a frontend, add frontend to spec.components in /repo/services/ledger.yaml first",
  );
});

test("a bff-only service with no lock entry gets no appImages entry, so it keeps the template bff image, and nothing fails", async () => {
  declaringBffOnly("ledger");
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: { undercurrent: lockService("undercurrent") },
  });

  const result = await applyGoldenPathAppImages(
    repositoryWith(flagsOn, []),
    runner,
  );

  expect(result.goldenPathDelivery?.appImages).toEqual(
    appImagesFor(["undercurrent"]),
  );
  expect(stderr).not.toHaveBeenCalledWith(expect.stringContaining("ledger"));
});

function absentWarningFor(service: string): string {
  const warning = vi
    .mocked(stderr)
    .mock.calls.map(([chunk]) => String(chunk))
    .find((chunk) => chunk.includes(`app image service ${service} is absent`));
  if (warning === undefined) {
    throw new Error(`no absent warning was written for ${service}`);
  }
  return warning;
}

test("refuses a stale entry with no frontend when its record declares a frontend, before it verifies the entry, naming the record file", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: {
      ledger: {
        commit: sha,
        components: { bff: lockService("ledger").components.bff },
      },
    },
  });

  await expect(
    applyGoldenPathAppImages(repositoryWith(flagsOn), runner),
  ).rejects.toThrow("/repo/services/ledger.yaml needs a frontend");
  expect(verifyAppImageService).not.toHaveBeenCalled();
});

test("the absent warning for a bff-only entry names only --bff, because the entry has no frontend", async () => {
  declaringBffOnly("ledger");
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: {
      undercurrent: lockService("undercurrent"),
      ledger: {
        commit: sha,
        components: { bff: lockService("ledger").components.bff },
      },
    },
  });
  vi.mocked(verifyAppImageService).mockImplementation(
    async (_runner, service) => (service === "ledger" ? "absent" : "ready"),
  );

  await applyGoldenPathAppImages(repositoryWith(flagsOn), runner);

  const warning = absentWarningFor("ledger");
  expect(warning).toContain("--bff sha256:<hex>");
  expect(warning).not.toContain("--frontend");
});

test("the absent warning for an entry with a frontend names --frontend with its digest", async () => {
  vi.mocked(verifyAppImageService).mockImplementation(
    async (_runner, service) => (service === "ledger" ? "absent" : "ready"),
  );

  await applyGoldenPathAppImages(repositoryWith(flagsOn), runner);

  expect(absentWarningFor("ledger")).toContain("--frontend sha256:<hex>");
});

test("checks each service against its signing repository and the subjects from trustedAppSubjects", async () => {
  await applyGoldenPathAppImages(repositoryWith(flagsOn), runner);

  expect(verifyAppImageService).toHaveBeenCalledWith(
    runner,
    "undercurrent",
    lock.services.undercurrent,
    "github.com/corekraft/kore",
    [subject],
  );
});

test("throws when verifying a service throws, and never treats that service as absent", async () => {
  vi.mocked(verifyAppImageService).mockRejectedValue(
    new Error(
      "app image service undercurrent frontend failed the signature check",
    ),
  );

  await expect(
    applyGoldenPathAppImages(repositoryWith(flagsOn), runner),
  ).rejects.toThrow("app image service undercurrent frontend");
});

test("throws before any cluster command when the lock has the wrong shape", async () => {
  vi.mocked(readAppImageLock).mockRejectedValue(
    new Error("app image lock has no services object"),
  );

  await expect(
    applyGoldenPathAppImages(repositoryWith(flagsOn), runner),
  ).rejects.toThrow("has no services object");
  expect(verifyAppImageService).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});
