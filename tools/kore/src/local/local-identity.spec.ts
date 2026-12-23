import {
  access,
  mkdir,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { appUp } from "../app/index.js";
import { featureEnabled, isLocalProvider } from "../config/index.js";
import {
  buildAndSignLocalImage,
  loadImageLock,
  pruneStaleImageTags,
} from "../images/index.js";
import { platformUp } from "../platform/index.js";
import { environmentStatePath } from "../runtime/index.js";
import { localUp } from "./local.js";
import {
  builtImage,
  fakeRepository,
  fakeRunner,
  imageLock,
} from "./local-support.js";

vi.mock("node:fs/promises");
vi.mock("node:path");
vi.mock("../app/index.js");
vi.mock("../cluster/index.js");
vi.mock("../config/index.js");
vi.mock("../images/index.js");
vi.mock("../platform/index.js");
vi.mock("../security/index.js");
vi.mock("../runtime/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../runtime/index.js")>()),
  environmentStatePath: vi.fn(),
}));

const flagged = fakeRepository({
  features: { "local-up-skip-without-identity": true },
});
const unflagged = fakeRepository();

function noFile(): NodeJS.ErrnoException {
  return Object.assign(new Error("ENOENT"), { code: "ENOENT" });
}

beforeEach(() => {
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(dirname).mockImplementation((path) =>
    path.slice(0, path.lastIndexOf("/")),
  );
  vi.mocked(environmentStatePath).mockImplementation(
    (root, environment, file) =>
      `${root}/.kore/state/environments/${environment}/${file}`,
  );
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(featureEnabled).mockImplementation(
    (environment, flag) => environment.features?.[flag] === true,
  );
  vi.mocked(pruneStaleImageTags).mockResolvedValue(undefined);
  vi.mocked(loadImageLock).mockResolvedValue(imageLock("reference", "catalog"));
  vi.mocked(readdir).mockResolvedValue(["sops-canary.enc.yaml"] as never);
  vi.mocked(readFile).mockRejectedValue(noFile());
  vi.mocked(mkdir).mockResolvedValue(undefined);
  vi.mocked(rm).mockResolvedValue(undefined);
  vi.mocked(writeFile).mockResolvedValue(undefined);
});

test("local up with no age identity skips the sops decrypt, then still runs each locked build and app install, in the order of the command", async () => {
  vi.stubEnv("SOPS_AGE_KEY", "");
  vi.stubEnv("SOPS_AGE_KEY_FILE", "");
  vi.mocked(access).mockRejectedValue(noFile());
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  const real = await vi.importActual<typeof import("../security/index.js")>(
    "../security/index.js",
  );
  const calls: string[] = [];
  vi.mocked(platformUp).mockImplementation(async () => {
    calls.push("platform");
  });
  vi.mocked(buildAndSignLocalImage).mockImplementation(
    async (_repository, _runner, application) => {
      calls.push(`build:${application}`);
      return builtImage(application);
    },
  );
  vi.mocked(appUp).mockImplementation(async (_repository, _runner, name) => {
    calls.push(`app:${name}`);
  });
  const { runner, run } = fakeRunner();
  run.mockImplementation(async (command) => {
    if (command === "sops") {
      throw new Error(
        "sops --decrypt failed (128): Failed to get the data key",
      );
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  await localUp(flagged, runner, {
    syncSecrets: async (target, targetRunner) => {
      calls.push("secrets");
      return await real.syncLocalSecrets(target, targetRunner);
    },
  });
  expect(calls).toEqual([
    "platform",
    "secrets",
    "build:catalog",
    "app:catalog",
    "build:reference",
    "app:reference",
  ]);
  expect(run.mock.calls.some(([command]) => command === "sops")).toBe(false);
  expect(stderr).toHaveBeenCalledWith(
    expect.stringContaining("skipped: no matching age identity"),
  );
});

test("local up with the flag off and no age identity stops at the sops decrypt, before any build, as before the flag existed", async () => {
  vi.stubEnv("SOPS_AGE_KEY", "");
  vi.stubEnv("SOPS_AGE_KEY_FILE", "");
  vi.mocked(access).mockRejectedValue(noFile());
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  const real = await vi.importActual<typeof import("../security/index.js")>(
    "../security/index.js",
  );
  const calls: string[] = [];
  vi.mocked(platformUp).mockImplementation(async () => {
    calls.push("platform");
  });
  vi.mocked(buildAndSignLocalImage).mockImplementation(
    async (_repository, _runner, application) => {
      calls.push(`build:${application}`);
      return builtImage(application);
    },
  );
  const { runner, run } = fakeRunner();
  run.mockImplementation(async (command) => {
    if (command === "sops") {
      throw new Error(
        "sops --decrypt failed (128): Failed to get the data key",
      );
    }
    return { stdout: "", stderr: "", code: 0 };
  });
  await expect(
    localUp(unflagged, runner, {
      syncSecrets: async (target, targetRunner) => {
        calls.push("secrets");
        return await real.syncLocalSecrets(target, targetRunner);
      },
    }),
  ).rejects.toThrow("Failed to get the data key");
  expect(calls).toEqual(["platform", "secrets"]);
});
