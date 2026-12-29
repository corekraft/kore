import { beforeEach, expect, test, vi } from "vitest";
import {
  appImageTrustFlag,
  featureEnabled,
  goldenPathAppImagesFlag,
  registryTailnetForwardFlag,
} from "../config/index.js";
import {
  copyAppImageService,
  lockAppImage,
  type AppImageCopyResult,
  type AppImageService,
} from "../images/index.js";
import { imagesCommand } from "./commands-images.js";
import { fakeContext, parsedArgs } from "./cli-support.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";

vi.mock("../config/index.js", () => ({
  appImageTrustFlag: "app-image-trust",
  goldenPathAppImagesFlag: "golden-path-app-images",
  registryTailnetForwardFlag: "registry-tailnet-forward",
  featureEnabled: vi.fn(),
}));
vi.mock("../images/index.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const commit = "a".repeat(40);
const frontend = `sha256:${"1".repeat(64)}`;
const bff = `sha256:${"2".repeat(64)}`;

const source = "/work/undercurrent";

const lockFlags: Record<string, string> = {
  service: "undercurrent",
  commit,
  frontend,
  bff,
  source,
};

const lockRequest = {
  service: "undercurrent",
  commit,
  frontend,
  bff,
  source,
};

const entry: AppImageService = {
  commit,
  components: {
    frontend: {
      repository: "ghcr.io/corekraft/undercurrent/frontend",
      digest: frontend,
    },
    bff: {
      repository: "ghcr.io/corekraft/undercurrent/bff",
      digest: bff,
    },
  },
};

function flagsOn(...names: string[]): void {
  vi.mocked(featureEnabled).mockImplementation((_environment, flag) =>
    names.includes(flag),
  );
}

function givenFlags(values: Record<string, string>): void {
  vi.mocked(stringFlag).mockImplementation((_parsed, name) => values[name]);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(lockAppImage).mockResolvedValue(entry);
  givenFlags(lockFlags);
});

test("images lock refuses while golden-path-app-images is off, names the flag, and starts no lock", async () => {
  flagsOn(appImageTrustFlag);
  const context = fakeContext({
    command: "images",
    action: "lock",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow(
    "golden-path-app-images",
  );
  expect(lockAppImage).not.toHaveBeenCalled();
  expect(context.mutate).not.toHaveBeenCalled();
});

test("images lock refuses while app-image-trust is off, names the flag, and starts no lock", async () => {
  flagsOn(goldenPathAppImagesFlag);
  const context = fakeContext({
    command: "images",
    action: "lock",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow("app-image-trust");
  expect(lockAppImage).not.toHaveBeenCalled();
  expect(context.mutate).not.toHaveBeenCalled();
});

test("images lock names the flag it lacks, and reads nothing, when --commit is missing", async () => {
  flagsOn(goldenPathAppImagesFlag, appImageTrustFlag);
  givenFlags({ service: "undercurrent", frontend, bff });
  const context = fakeContext({
    command: "images",
    action: "lock",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow("--commit");
  expect(lockAppImage).not.toHaveBeenCalled();
});

test("images lock names the --source flag it lacks, and reads nothing, when --source is missing", async () => {
  flagsOn(goldenPathAppImagesFlag, appImageTrustFlag);
  givenFlags({ service: "undercurrent", commit, frontend, bff });
  const context = fakeContext({
    command: "images",
    action: "lock",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow("--source");
  expect(lockAppImage).not.toHaveBeenCalled();
  expect(context.mutate).not.toHaveBeenCalled();
});

test("images lock takes the environment lock once and prints the locked entry with --json", async () => {
  flagsOn(goldenPathAppImagesFlag, appImageTrustFlag);
  const context = fakeContext({
    command: "images",
    action: "lock",
    parsed: parsedArgs(),
    json: true,
  });

  await expect(imagesCommand(context)).resolves.toBe(0);
  expect(context.mutate).toHaveBeenCalledTimes(1);
  expect(context.mutate).toHaveBeenCalledWith(
    "images lock",
    expect.any(Function),
  );
  expect(lockAppImage).toHaveBeenCalledWith(
    context.runner,
    context.repository,
    lockRequest,
  );
  expect(print).toHaveBeenCalledWith(entry, true);
});

test("images lock needs no --frontend, and locks a service with only a bff image", async () => {
  flagsOn(goldenPathAppImagesFlag, appImageTrustFlag);
  vi.mocked(stringFlag).mockImplementation((_parsed, name) =>
    name === "frontend" ? undefined : lockFlags[name],
  );
  const context = fakeContext({
    command: "images",
    action: "lock",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).resolves.toBe(0);
  expect(lockAppImage).toHaveBeenCalledWith(
    context.runner,
    context.repository,
    { service: "undercurrent", commit, bff, source },
  );
});

const copyResult: AppImageCopyResult = {
  service: "undercurrent",
  images: [],
};

test("images refuses any action other than lock, copy-app or verify-release, naming all three, and starts no lock", async () => {
  flagsOn(goldenPathAppImagesFlag, appImageTrustFlag);
  const context = fakeContext({
    command: "images",
    action: "build",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow(
    "lock, copy-app or verify-release",
  );
  expect(lockAppImage).not.toHaveBeenCalled();
  expect(copyAppImageService).not.toHaveBeenCalled();
  expect(context.mutate).not.toHaveBeenCalled();
});

test("images names the lock command with --frontend as optional when it refuses an unknown action", async () => {
  flagsOn(goldenPathAppImagesFlag, appImageTrustFlag);
  const context = fakeContext({
    command: "images",
    action: "build",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow(
    "[--frontend sha256:<hex>] --bff sha256:<hex>",
  );
});

test("images copy-app refuses while registry-tailnet-forward is off, names the flag and the command, and copies nothing", async () => {
  flagsOn(appImageTrustFlag);
  const context = fakeContext({
    command: "images",
    action: "copy-app",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow(
    "images copy-app needs the flag registry-tailnet-forward",
  );
  expect(copyAppImageService).not.toHaveBeenCalled();
  expect(context.mutate).not.toHaveBeenCalled();
});

test("images copy-app refuses while app-image-trust is off, names the flag, and copies nothing", async () => {
  flagsOn(registryTailnetForwardFlag);
  const context = fakeContext({
    command: "images",
    action: "copy-app",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow(
    "images copy-app needs the flag app-image-trust",
  );
  expect(copyAppImageService).not.toHaveBeenCalled();
  expect(context.mutate).not.toHaveBeenCalled();
});

test("images copy-app names images copy-app and reads nothing when --service is missing", async () => {
  flagsOn(registryTailnetForwardFlag, appImageTrustFlag);
  givenFlags({});
  const context = fakeContext({
    command: "images",
    action: "copy-app",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow(
    "images copy-app needs --service",
  );
  expect(copyAppImageService).not.toHaveBeenCalled();
  expect(context.mutate).not.toHaveBeenCalled();
});

test("images copy-app copies the named service in the environment lock and prints the result with --json", async () => {
  flagsOn(registryTailnetForwardFlag, appImageTrustFlag);
  vi.mocked(copyAppImageService).mockResolvedValue(copyResult);
  const context = fakeContext({
    command: "images",
    action: "copy-app",
    parsed: parsedArgs(),
    json: true,
  });

  await expect(imagesCommand(context)).resolves.toBe(0);
  expect(context.mutate).toHaveBeenCalledTimes(1);
  expect(context.mutate).toHaveBeenCalledWith(
    "images copy-app",
    expect.any(Function),
  );
  expect(copyAppImageService).toHaveBeenCalledWith(
    context.repository,
    context.runner,
    "undercurrent",
  );
  expect(lockAppImage).not.toHaveBeenCalled();
  expect(print).toHaveBeenCalledWith(copyResult, true);
});
