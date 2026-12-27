import { beforeEach, expect, test, vi } from "vitest";
import {
  appImageTrustFlag,
  featureEnabled,
  registryTailnetForwardFlag,
  trustedAppSubjects,
} from "../config/index.js";
import { componentRefusal } from "./app-image-components.js";
import { prepareAppImageCopy } from "./app-image-copy-data.js";
import { readAppImageLock, type AppImageService } from "./app-image-lock.js";
import { appImageReference } from "./app-image-reference.js";
import { fakeRepository } from "./images-support.js";
import { tailnetForwardApplies } from "./registry.js";
import { readServiceSourceRepository } from "./service-source-repository.js";

vi.mock("../config/index.js");
vi.mock("./app-image-components.js");
vi.mock("./registry.js");
vi.mock("./app-image-lock.js");
vi.mock("./app-image-reference.js");
vi.mock("./service-source-repository.js");

const service = "board";

const entry: AppImageService = {
  commit: "0123456789abcdef0123456789abcdef01234567",
  components: {
    frontend: {
      repository: "ghcr.io/corekraft/board/ui",
      digest: `sha256:${"a".repeat(64)}`,
    },
    bff: {
      repository: "ghcr.io/corekraft/board/api",
      digest: `sha256:${"b".repeat(64)}`,
    },
  },
};

function flagsOff(...off: string[]) {
  return (_environment: unknown, flag: string) => !off.includes(flag);
}

function refusal(text: string): Error {
  return new Error(text);
}

const tailnetOffMessage =
  "The flag registry-tailnet-forward is off in local. The flag applies only to a managed environment. To fix: copy the app images in a managed environment instead";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(tailnetForwardApplies).mockReturnValue(true);
  vi.mocked(trustedAppSubjects).mockReturnValue(["subject"]);
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: { board: entry },
  });
  vi.mocked(readServiceSourceRepository).mockResolvedValue({
    file: "record.yaml",
    repository: "github.com/corekraft/board",
    signingRepository: "github.com/corekraft/kore",
    declaresFrontend: true,
  });
  vi.mocked(appImageReference)
    .mockReturnValueOnce("reference/")
    .mockImplementationOnce((_repository, component) => component.repository);
});

test("returns the entry, the signing repository to verify against, the subjects and the two references for a service", async () => {
  const copy = await prepareAppImageCopy(fakeRepository(), service);

  expect(copy).toEqual({
    entry,
    source: "github.com/corekraft/kore",
    subjects: ["subject"],
    references: {
      frontend: "reference/",
      bff: "ghcr.io/corekraft/board/api",
    },
  });
  expect(readAppImageLock).toHaveBeenCalledWith("/repo", "local");
  expect(readServiceSourceRepository).toHaveBeenCalledWith(
    "/repo",
    "local",
    service,
  );
});

test("refuses a copy while registry-tailnet-forward is off, before it reads the lock", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    flagsOff(registryTailnetForwardFlag),
  );

  await expect(prepareAppImageCopy(fakeRepository(), service)).rejects.toThrow(
    refusal(tailnetOffMessage),
  );
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("tells a managed environment to record the outcome and activate the flag for it, while it is off", async () => {
  vi.mocked(featureEnabled).mockImplementation(
    flagsOff(registryTailnetForwardFlag),
  );

  await expect(
    prepareAppImageCopy(
      fakeRepository({ name: "vps", provider: "managed" }),
      service,
    ),
  ).rejects.toThrow(
    refusal(
      "The flag registry-tailnet-forward is off in vps. To fix: record the live-run outcome for registry-tailnet-forward in vps, then run harness flag activate registry-tailnet-forward --environment vps",
    ),
  );
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("refuses a copy when the registry forward does not apply to the environment", async () => {
  vi.mocked(tailnetForwardApplies).mockReturnValue(false);

  await expect(prepareAppImageCopy(fakeRepository(), service)).rejects.toThrow(
    refusal(
      "The registry forward does not apply to the local environment. The forward needs a managed environment whose registry is in-cluster (has a clusterIP). To fix: copy the app images in such an environment",
    ),
  );
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("refuses a copy while app-image-trust is off", async () => {
  vi.mocked(featureEnabled).mockImplementation(flagsOff(appImageTrustFlag));

  await expect(prepareAppImageCopy(fakeRepository(), service)).rejects.toThrow(
    refusal(
      "The flag app-image-trust is off. To fix: record the live-run outcome for app-image-trust in local, then run harness flag activate app-image-trust --environment local",
    ),
  );
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("refuses a copy when no subject is trusted for the environment", async () => {
  vi.mocked(trustedAppSubjects).mockReturnValue([]);

  await expect(prepareAppImageCopy(fakeRepository(), service)).rejects.toThrow(
    refusal(
      "The environment local has no subject in trust.appSubjects. To fix: add the platform image workflow at its 40 hex commit to trust.appSubjects",
    ),
  );
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("refuses a copy when the app image lock is missing", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue(undefined);

  await expect(prepareAppImageCopy(fakeRepository(), service)).rejects.toThrow(
    refusal(
      "The app image lock of local has no entry for the service board. To fix: run kore images lock --source <folder> for the service, then copy again",
    ),
  );
  expect(readServiceSourceRepository).not.toHaveBeenCalled();
});

test("refuses a copy with the refusal componentRefusal gives for the entry and its record, before it builds any reference", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: {
      board: {
        commit: entry.commit,
        components: { bff: entry.components.bff },
      },
    },
  });
  vi.mocked(componentRefusal).mockReturnValue(
    "app image lock of board has no frontend digest, refused by the record",
  );

  await expect(prepareAppImageCopy(fakeRepository(), service)).rejects.toThrow(
    "app image lock of board has no frontend digest, refused by the record",
  );
  expect(componentRefusal).toHaveBeenCalledWith(
    service,
    expect.objectContaining({ file: "record.yaml" }),
    expect.objectContaining({ commit: entry.commit }),
  );
  expect(appImageReference).not.toHaveBeenCalled();
});

test("a bff-only entry that its record accepts gives references with the bff alone and no frontend key", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: {
      board: {
        commit: entry.commit,
        components: { bff: entry.components.bff },
      },
    },
  });
  vi.mocked(componentRefusal).mockReturnValue(undefined);
  vi.mocked(appImageReference).mockReset();
  vi.mocked(appImageReference).mockImplementation(
    (_repository, component) => component.repository,
  );

  const copy = await prepareAppImageCopy(fakeRepository(), service);

  expect(copy.references).toStrictEqual({
    bff: "ghcr.io/corekraft/board/api",
  });
  expect(appImageReference).toHaveBeenCalledTimes(1);
});

test("refuses a copy when the lock has no entry for the service", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue({
    version: 1,
    services: {},
  });

  await expect(prepareAppImageCopy(fakeRepository(), service)).rejects.toThrow(
    refusal(
      "The app image lock of local has no entry for the service board. To fix: run kore images lock --source <folder> for the service, then copy again",
    ),
  );
  expect(readServiceSourceRepository).not.toHaveBeenCalled();
});
