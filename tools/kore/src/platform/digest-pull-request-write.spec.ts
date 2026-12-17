import { beforeEach, expect, test, vi, type Mock } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  digestFilePath,
  releaseLockAssets,
  writeDigestPullRequestFile,
} from "./digest-pull-request.js";
import { describeSigners, isReleaseLock } from "./release-lock.js";

vi.mock("../config/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../config/index.js")>()),
  featureEnabled: vi.fn(),
}));
vi.mock("./release-lock.js");
vi.mock("node:fs/promises");

const tag = "v1.2.3";
const releaseSigner = `https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/tags/${tag}`;
const mainSigner =
  "https://github.com/corekraft/kore/.github/workflows/release.yaml@refs/heads/main";

function repositoryIn(name: string): Repository {
  return {
    root: "/repo",
    environment: { name },
  } as unknown as Repository;
}

function signersOf(lock: unknown): string[] {
  return (lock as { authorizedSigners: string[] }).authorizedSigners;
}

function digestOf(seed: string): string {
  return `sha256:${seed.repeat(64)}`;
}

function entryNameOf(asset: string): string {
  return asset.replace(/\.lock\.json$/, "");
}

function lockText(asset: string, signer: string = releaseSigner): string {
  const entry =
    asset === "platform-charts.lock.json"
      ? {
          chart: `ghcr.io/corekraft/charts/${entryNameOf(asset)}`,
          version: "1.2.3",
          digest: digestOf("a"),
        }
      : {
          image: `ghcr.io/corekraft/kore/${entryNameOf(asset)}`,
          digest: digestOf("b"),
          signer,
        };
  return `${JSON.stringify({
    version: 1,
    authorizedSigners: [signer],
    entries: { [entryNameOf(asset)]: entry },
  })}\n`;
}

function completeRelease(): Record<string, string> {
  return Object.fromEntries(
    releaseLockAssets.map((name) => [name, lockText(name)]),
  );
}

function releaseRunner(assets: Record<string, string>): {
  runner: Runner;
  run: Mock;
} {
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    if (args[1] === "view") {
      return { stdout: `${Object.keys(assets).join("\n")}\n` };
    }
    const pattern = args[args.indexOf("--pattern") + 1] ?? "";
    return { stdout: assets[pattern] ?? "" };
  });
  return { runner: { run } as unknown as Runner, run };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(isReleaseLock).mockImplementation((lock) =>
    signersOf(lock).every((signer) =>
      /@refs\/tags\/v\d+\.\d+\.\d+$/.test(signer),
    ),
  );
  vi.mocked(describeSigners).mockImplementation((lock) =>
    signersOf(lock).join(", "),
  );
});

test("writes the chart and image digests of a complete lock set into the nonprod digest file", async () => {
  const { runner } = releaseRunner(completeRelease());
  const writeFile = vi.fn(async () => undefined);
  const path = await writeDigestPullRequestFile(
    runner,
    repositoryIn("nonprod"),
    tag,
    writeFile,
  );
  expect(digestFilePath).toBe(
    "infra/environments/nonprod/release-digests.json",
  );
  expect(path).toBe(`/repo/${digestFilePath}`);
  expect(writeFile).toHaveBeenCalledTimes(1);
  const [written, text] = writeFile.mock.calls[0] as unknown as [
    string,
    string,
  ];
  expect(written).toBe(`/repo/${digestFilePath}`);
  const file = JSON.parse(text) as {
    version: number;
    release: string;
    entries: Record<string, { ref: string; digest: string; asset: string }>;
  };
  expect(file.version).toBe(1);
  expect(file.release).toBe(tag);
  expect(Object.keys(file.entries)).toHaveLength(releaseLockAssets.length);
  expect(file.entries["platform-charts"]).toEqual({
    ref: "ghcr.io/corekraft/charts/platform-charts",
    digest: digestOf("a"),
    asset: "platform-charts.lock.json",
  });
  expect(file.entries["canary-prober-image"]).toEqual({
    ref: "ghcr.io/corekraft/kore/canary-prober-image",
    digest: digestOf("b"),
    asset: "canary-prober-image.lock.json",
  });
});

test("refuses an incomplete lock set and writes no file", async () => {
  const assets = completeRelease();
  delete assets["canary-prober-image.lock.json"];
  const { runner } = releaseRunner(assets);
  const writeFile = vi.fn(async () => undefined);
  await expect(
    writeDigestPullRequestFile(runner, repositoryIn("nonprod"), tag, writeFile),
  ).rejects.toThrow(
    "release v1.2.3 is missing canary-prober-image.lock.json, and a digest pull request needs all six lock assets",
  );
  expect(writeFile).not.toHaveBeenCalled();
});

test("refuses a lock signed on main and writes no file", async () => {
  const assets = completeRelease();
  assets["platform-charts.lock.json"] = lockText(
    "platform-charts.lock.json",
    mainSigner,
  );
  const { runner } = releaseRunner(assets);
  const writeFile = vi.fn(async () => undefined);
  await expect(
    writeDigestPullRequestFile(runner, repositoryIn("nonprod"), tag, writeFile),
  ).rejects.toThrow(
    `platform-charts.lock.json is signed by ${mainSigner}, which is not release automation at ${tag}`,
  );
  expect(writeFile).not.toHaveBeenCalled();
});

test("refuses prod, naming the environment, and reads no release", async () => {
  const { runner, run } = releaseRunner(completeRelease());
  const writeFile = vi.fn(async () => undefined);
  await expect(
    writeDigestPullRequestFile(runner, repositoryIn("prod"), tag, writeFile),
  ).rejects.toThrow(
    "digest file applies to nonprod only, and this run is for prod. To fix: run kore platform digest-pr --write --environment nonprod",
  );
  expect(run).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});

test("refuses while argocd-core-sync-waves is off, naming the flag, and reads no release", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { runner, run } = releaseRunner(completeRelease());
  const writeFile = vi.fn(async () => undefined);
  await expect(
    writeDigestPullRequestFile(runner, repositoryIn("nonprod"), tag, writeFile),
  ).rejects.toThrow(
    "digest file needs the flag argocd-core-sync-waves, which is off for nonprod, so no release was read and no file was written",
  );
  expect(run).not.toHaveBeenCalled();
  expect(writeFile).not.toHaveBeenCalled();
});

test("refuses a lock entry that names no digest, naming the asset and the entry", async () => {
  const assets = completeRelease();
  assets["backstage-image.lock.json"] = `${JSON.stringify({
    version: 1,
    authorizedSigners: [releaseSigner],
    entries: { backstage: { image: "ghcr.io/corekraft/kore/backstage" } },
  })}\n`;
  const { runner } = releaseRunner(assets);
  const writeFile = vi.fn(async () => undefined);
  await expect(
    writeDigestPullRequestFile(runner, repositoryIn("nonprod"), tag, writeFile),
  ).rejects.toThrow(
    "backstage-image.lock.json entry backstage has no sha256 digest",
  );
  expect(writeFile).not.toHaveBeenCalled();
});
