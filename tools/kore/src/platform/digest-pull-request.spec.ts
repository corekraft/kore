import { createHash } from "node:crypto";
import { beforeEach, expect, test, vi, type Mock } from "vitest";
import { featureEnabled, type Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  releaseLockAssets,
  shadowDigestPullRequest,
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
const repository = {
  root: "/repo",
  environment: { name: "local" },
} as unknown as Repository;

function signersOf(lock: unknown): string[] {
  return (lock as { authorizedSigners: string[] }).authorizedSigners;
}

function lockText(name: string, signer: string = releaseSigner): string {
  return `${JSON.stringify({ version: 1, asset: name, authorizedSigners: [signer], entries: {} })}\n`;
}

function sha256(text: string): string {
  return `sha256:${createHash("sha256").update(text).digest("hex")}`;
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

function completeRelease(): Record<string, string> {
  return Object.fromEntries(
    releaseLockAssets.map((name) => [name, lockText(name)]),
  );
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

test("refuses to read any release while golden-path-digest-pr is off, naming the flag", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { runner, run } = releaseRunner(completeRelease());
  await expect(
    shadowDigestPullRequest(runner, repository, tag),
  ).rejects.toThrow(
    "digest pull request needs the flag golden-path-digest-pr, which is off for local, so no release was read",
  );
  expect(run).not.toHaveBeenCalled();
});

test("refuses a tag that is not vX.Y.Z before it reads the release", async () => {
  const { runner, run } = releaseRunner(completeRelease());
  await expect(
    shadowDigestPullRequest(runner, repository, "main"),
  ).rejects.toThrow("digest pull request needs a release tag vX.Y.Z, got main");
  expect(run).not.toHaveBeenCalled();
});

test("prints a body with one line per lock asset of a complete release, each with its sha256 and signer", async () => {
  const assets = completeRelease();
  const { runner } = releaseRunner(assets);
  const body = await shadowDigestPullRequest(runner, repository, tag);
  expect(body.split("\n")).toEqual(
    expect.arrayContaining(
      releaseLockAssets.map(
        (name) =>
          `- ${name}: ${sha256(assets[name] ?? "")}, signed by ${releaseSigner}`,
      ),
    ),
  );
  expect(body).toContain(tag);
});

test("refuses a release that is missing one of the six lock assets, naming the missing asset and downloading none", async () => {
  const assets = completeRelease();
  delete assets["canary-prober-image.lock.json"];
  const { runner, run } = releaseRunner(assets);
  await expect(
    shadowDigestPullRequest(runner, repository, tag),
  ).rejects.toThrow(
    "release v1.2.3 is missing canary-prober-image.lock.json, and a digest pull request needs all six lock assets",
  );
  expect(
    run.mock.calls.filter(([, args]) => args[1] === "download"),
  ).toHaveLength(0);
});

test("refuses a lock signed by a main identity, naming the asset and the signer that signed it", async () => {
  const assets = completeRelease();
  assets["platform-charts.lock.json"] = lockText(
    "platform-charts.lock.json",
    mainSigner,
  );
  const { runner } = releaseRunner(assets);
  await expect(
    shadowDigestPullRequest(runner, repository, tag),
  ).rejects.toThrow(
    `platform-charts.lock.json is signed by ${mainSigner}, which is not release automation at ${tag}`,
  );
});

test("refuses a lock signed at another release tag, so a lock cannot ride on a different release", async () => {
  const otherSigner = releaseSigner.replace(tag, "v1.0.0");
  const assets = completeRelease();
  assets["backstage-image.lock.json"] = lockText(
    "backstage-image.lock.json",
    otherSigner,
  );
  const { runner } = releaseRunner(assets);
  await expect(
    shadowDigestPullRequest(runner, repository, tag),
  ).rejects.toThrow(
    `backstage-image.lock.json is signed by ${otherSigner}, which is not release automation at ${tag}`,
  );
});

test("refuses a lock asset that is not JSON, naming the asset, since it cannot be read as a lock", async () => {
  const assets = completeRelease();
  assets["template-images.lock.json"] = "<html>not a lock</html>";
  const { runner } = releaseRunner(assets);
  await expect(
    shadowDigestPullRequest(runner, repository, tag),
  ).rejects.toThrow(
    `template-images.lock.json of ${tag} is not JSON, so it is not a lock`,
  );
});

test("reads only release assets and opens no pull request", async () => {
  const { runner, run } = releaseRunner(completeRelease());
  await shadowDigestPullRequest(runner, repository, tag);
  for (const [command, args] of run.mock.calls) {
    expect(command).toBe("gh");
    expect(args[0]).toBe("release");
  }
});
