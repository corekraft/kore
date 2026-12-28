import { beforeEach, expect, test, vi } from "vitest";
import { isLocalProvider, type Repository } from "../config/index.js";
import { readAppImageLock, type AppImageLock } from "../images/index.js";
import {
  appImageValues,
  componentDeclarationValues,
  composeAppImageLock,
} from "./golden-path-delivery-app-references.js";
import { fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../images/index.js");

const sha = "a".repeat(40);
const digest = (c: string) => `sha256:${c.repeat(64)}`;
const repository: Repository = fakeRepository();
const appImagesOn: Repository = fakeRepository({
  features: { "golden-path-app-images": true },
});
const appLock: AppImageLock = {
  version: 1,
  services: {
    undercurrent: {
      commit: sha,
      components: {
        frontend: {
          repository: "ghcr.io/corekraft/undercurrent/frontend",
          digest: digest("3"),
        },
        bff: {
          repository: "ghcr.io/corekraft/undercurrent/bff",
          digest: digest("4"),
        },
      },
    },
  },
};

beforeEach(() => {
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(readAppImageLock).mockResolvedValue(appLock);
});

test("with golden-path-app-images off, resolves no lock and reads none", async () => {
  await expect(composeAppImageLock(repository)).resolves.toBeUndefined();
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("with golden-path-app-images off, resolves no lock even in an environment that is not local", async () => {
  vi.mocked(isLocalProvider).mockReturnValue(false);
  await expect(composeAppImageLock(repository)).resolves.toBeUndefined();
});

test("with golden-path-app-images on and a local environment, resolves the lock it reads once", async () => {
  const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  await expect(composeAppImageLock(appImagesOn)).resolves.toEqual(appLock);
  expect(readAppImageLock).toHaveBeenCalledTimes(1);
  expect(readAppImageLock).toHaveBeenCalledWith("/repo", "local");
  expect(write).not.toHaveBeenCalled();
  write.mockRestore();
});

test("with golden-path-app-images on and no lock, resolves no lock and writes one warning naming kore images lock", async () => {
  vi.mocked(readAppImageLock).mockResolvedValue(undefined);
  const write = vi.spyOn(process.stderr, "write").mockReturnValue(true);
  await expect(composeAppImageLock(appImagesOn)).resolves.toBeUndefined();
  expect(write).toHaveBeenCalledTimes(1);
  const warning = String(write.mock.calls[0]?.[0]);
  expect(warning.startsWith("warning: ")).toBe(true);
  expect(warning).toContain("kore images lock");
  expect(warning).toContain("[--frontend sha256:<hex>]");
  expect(warning).toContain("--source <folder>");
  write.mockRestore();
});

test("with golden-path-app-images on and an environment that is not local, refuses before it reads the lock", async () => {
  vi.mocked(isLocalProvider).mockReturnValue(false);
  await expect(composeAppImageLock(appImagesOn)).rejects.toThrow(
    "golden-path-app-images is on in environment local",
  );
  expect(readAppImageLock).not.toHaveBeenCalled();
});

test("with golden-path-app-images on, rejects with the error of a lock that cannot be read", async () => {
  vi.mocked(readAppImageLock).mockRejectedValue(
    new Error("app image lock is not valid JSON"),
  );
  await expect(composeAppImageLock(appImagesOn)).rejects.toThrow(
    "app image lock is not valid JSON",
  );
});

test("maps each component of a lock to its repository and digest", () => {
  expect(appImageValues(appLock)).toEqual({
    appImages: {
      undercurrent: {
        frontend: `ghcr.io/corekraft/undercurrent/frontend@${digest("3")}`,
        bff: `ghcr.io/corekraft/undercurrent/bff@${digest("4")}`,
      },
    },
  });
});

test("maps no lock to no app images", () => {
  expect(appImageValues(undefined)).toEqual({});
});

test("maps a lock with no services to no app images", () => {
  expect(appImageValues({ version: 1, services: {} })).toEqual({});
});

test("gives a service whose lock has only a bff image its locked bff image, and no frontend image", () => {
  const bffOnly = {
    commit: "a".repeat(40),
    components: {
      bff: {
        repository: "ghcr.io/corekraft/ledger/bff",
        digest: `sha256:${"4".repeat(64)}`,
      },
    },
  };

  expect(appImageValues({ version: 1, services: { ledger: bffOnly } })).toEqual(
    {
      appImages: {
        ledger: {
          bff: `ghcr.io/corekraft/ledger/bff@sha256:${"4".repeat(64)}`,
        },
      },
    },
  );
});

test("passes componentDeclarations while golden-path-app-images is on, so the ApplicationSet reads each record's frontend declaration", () => {
  const declared = fakeRepository({
    name: "local",
    features: { "golden-path-app-images": true },
  });

  expect(componentDeclarationValues(declared)).toEqual({
    componentDeclarations: true,
  });
});

test("passes no componentDeclarations while golden-path-app-images is off, so the ApplicationSet renders as before", () => {
  const plain = fakeRepository({
    name: "local",
    features: { "golden-path-app-images": false },
  });

  expect(componentDeclarationValues(plain)).toEqual({});
});
