import { beforeEach, expect, test, vi } from "vitest";
import {
  appImageTrustFlag,
  featureEnabled,
  goldenPathAppImagesFlag,
} from "../config/index.js";
import { lockAppImage, type AppImageService } from "../images/index.js";
import { imagesCommand } from "./commands-images.js";
import { fakeContext, parsedArgs } from "./cli-support.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";

vi.mock("../config/index.js", () => ({
  appImageTrustFlag: "app-image-trust",
  goldenPathAppImagesFlag: "golden-path-app-images",
  featureEnabled: vi.fn(),
}));
vi.mock("../images/index.js");
vi.mock("./flags.js");
vi.mock("./output.js");

const commit = "a".repeat(40);
const frontend = `sha256:${"1".repeat(64)}`;
const bff = `sha256:${"2".repeat(64)}`;

const lockFlags: Record<string, string> = {
  service: "undercurrent",
  commit,
  frontend,
  bff,
};

const lockRequest = {
  service: "undercurrent",
  commit,
  frontend,
  bff,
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

test("images refuses any action other than lock, naming kore images lock, and starts no lock", async () => {
  flagsOn(goldenPathAppImagesFlag, appImageTrustFlag);
  const context = fakeContext({
    command: "images",
    action: "build",
    parsed: parsedArgs(),
  });

  await expect(imagesCommand(context)).rejects.toThrow("kore images lock");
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
