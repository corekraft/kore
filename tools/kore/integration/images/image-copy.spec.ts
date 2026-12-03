import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  copyImages,
  ghcrOrganization,
  type ImageCopyOptions,
} from "../../src/images/index.js";
import {
  artifacts,
  digest,
  expectedCopies,
  FakeWorld,
  forward,
  ghcr,
  releasePath,
  repositoryWith,
  signers,
  token,
  workspace,
  type Workspace,
} from "./image-copy-support.js";

let repo: Workspace;

beforeEach(async () => {
  repo = await workspace();
});

afterEach(async () => {
  await repo.remove();
});

const flagOn = { "registry-tailnet-forward": true, "image-copy": true };

function copyWith(
  world: FakeWorld,
  extra: Partial<ImageCopyOptions> = {},
): Promise<unknown> {
  return copyImages({
    repository: repositoryWith(repo.root, flagOn),
    runner: world.runner,
    dependencies: { isPortOpen: async () => true, report: () => {} },
    platform: "linux",
    systemRoots: repo.systemRoots,
    ...extra,
  });
}

async function errorOf(promise: Promise<unknown>): Promise<Error> {
  return await promise.then(
    () => new Error("the copy did not fail"),
    (caught: unknown) => caught as Error,
  );
}

function referencesNamedBy(world: FakeWorld): string[] {
  return world.calls.flatMap((call) => {
    if (call.command === "crane") {
      return call.args.slice(1);
    }
    return call.command === "cosign" ? [call.args.at(-1) ?? ""] : [];
  });
}

const copiesOf = (world: FakeWorld): [string, string][] =>
  world.calls
    .filter((call) => call.command === "crane" && call.args[0] === "copy")
    .map((call) => [call.args[1] ?? "", call.args[2] ?? ""]);

test("a rebuild copies every digest the records name, the revert targets included, each with its signature and attestation tags, by digest", async () => {
  const world = new FakeWorld();

  const result = (await copyWith(world)) as {
    copied: string[];
    present: string[];
    verified: { reference: string; signer: string }[];
  };

  expect(copiesOf(world)).toEqual(expectedCopies());
  expect(result.copied).toHaveLength(36);
  expect(result.present).toEqual([]);
  expect(result.verified).toEqual(
    artifacts.map(([repository, char]) => ({
      reference: `${forward}/${repository}@${digest(char)}`,
      signer: signers[1],
    })),
  );
  expect(world.calls.find((call) => call.command === "git")).toEqual({
    command: "git",
    args: ["log", "--format=%H", "main", "--", releasePath],
    cwd: repo.root,
  });
});

test("a rerun copies nothing: every digest and tag is already in the registry with the same digest", async () => {
  const world = new FakeWorld();
  await copyWith(world);
  const copiesBefore = copiesOf(world).length;

  const rerun = (await copyWith(world)) as {
    copied: string[];
    present: string[];
    verified: unknown[];
  };

  expect(copiesOf(world)).toHaveLength(copiesBefore);
  expect(rerun.copied).toEqual([]);
  expect(rerun.present).toHaveLength(36);
  expect(rerun.verified).toHaveLength(12);
});

test("a digest GHCR no longer has is a named failure, and nothing is copied", async () => {
  const missing = `${ghcr}/corekraft/auth/bff@${digest("5")}`;
  const world = new FakeWorld({ missing: [missing] });

  const error = await errorOf(copyWith(world));

  expect(error.message).toBe(
    [
      "GHCR no longer has what the records name, so nothing was copied:",
      `  auth bff revert target: ${missing} is not in GHCR`,
      "To fix: restore the package in GHCR, or remove the digest from the release record, then rerun the copy.",
    ].join("\n"),
  );
  expect(copiesOf(world)).toEqual([]);
});

test("an error other than a missing digest is rethrown, never read as a missing digest", async () => {
  const world = new FakeWorld({
    ghcrFailure: {
      reference: `${ghcr}/corekraft/auth/frontend@${digest("a")}`,
      stderr: "dial tcp 140.82.112.33:443: i/o timeout",
    },
  });

  const error = await errorOf(copyWith(world));

  expect(error.message).toContain("dial tcp 140.82.112.33:443: i/o timeout");
  expect(error.message).not.toContain("is not in GHCR");
  expect(copiesOf(world)).toEqual([]);
});

test("no mutable tag is ever named: every reference a tool is handed is a digest or a derived signature or attestation tag", async () => {
  const world = new FakeWorld();
  await copyWith(world);

  const named = referencesNamedBy(world);

  expect(named.length).toBeGreaterThan(0);
  for (const reference of named) {
    expect(
      [ghcr, forward].some((host) => reference.startsWith(`${host}/`)),
    ).toBe(true);
    expect(reference.slice(reference.indexOf("/") + 1)).toMatch(
      /^[a-z0-9/._-]+(@sha256:[0-9a-f]{64}|:sha256-[0-9a-f]{64}\.(sig|att))$/,
    );
  }
});

test("a token that gh cannot print names the by-hand login step, and copies nothing", async () => {
  const world = new FakeWorld({ token: "" });

  const error = await errorOf(copyWith(world));

  expect(error.message).toBe(
    "the controller has no GHCR read login: run gh auth login on this controller (a by-hand rebuild step, see the recovery kit, item 8)",
  );
  expect(copiesOf(world)).toEqual([]);
});

test("a secret that a failing command echoes is redacted from the error, and the error still names the cause", async () => {
  const world = new FakeWorld({
    ghcrFailure: {
      reference: `${ghcr}/corekraft/auth/frontend@${digest("a")}`,
      stderr: `unauthorized: token ${token} was rejected`,
    },
  });

  const error = await errorOf(copyWith(world));

  expect(error.message).toBe(
    `crane digest ${ghcr}/corekraft/auth/frontend@${digest("a")} failed (1): unauthorized: token [REDACTED] was rejected`,
  );
  expect(error.message).not.toContain(token);
});

test("the copy is refused on a host that is not Linux, before any command runs", async () => {
  const world = new FakeWorld();

  const error = await errorOf(copyWith(world, { platform: "darwin" }));

  expect(error.message).toBe(
    "the image copy runs on Linux only (this host is darwin): run it from the controller, which is Linux",
  );
  expect(world.calls).toEqual([]);
});

test("the copy is refused while the tailnet forward flag is off, naming it, and starts no forward", async () => {
  const world = new FakeWorld();

  const error = await errorOf(
    copyImages({
      repository: repositoryWith(repo.root, { "image-copy": true }),
      runner: world.runner,
      platform: "linux",
      systemRoots: repo.systemRoots,
    }),
  );

  expect(error.message).toBe(
    "the image copy reaches the vps registry only through its tailnet forward (ADR 0143), which is off for vps. To fix: record the live-run outcome for registry-tailnet-forward in vps, then run harness flag activate registry-tailnet-forward for vps.",
  );
  expect(world.calls).toEqual([]);
});

test("a copied digest no trusted signer verifies is a named failure, naming its origin and destination", async () => {
  const destination = `${forward}/corekraft/auth/bff@${digest("b")}`;
  const world = new FakeWorld({ unverified: [destination] });

  const error = await errorOf(copyWith(world));

  expect(error.message).toBe(
    `auth bff: no trusted signer verifies ${destination}. To fix: check the image policy's trusted subjects for the environment, or re-sign or re-publish the digest, then rerun the copy.`,
  );
});

test("a registry that answers another digest after the copy is a named failure, not a pass", async () => {
  const destination = `${forward}/corekraft/auth/bff@${digest("b")}`;
  const world = new FakeWorld({ corrupt: destination });

  const error = await errorOf(copyWith(world));

  expect(error.message).toBe(
    `${destination} answered ${digest("c")} after the copy, not ${digest("b")}. To fix: delete the reference in the vps registry, then rerun the copy.`,
  );
});

test("the copy is the GHCR organization the release workflow publishes under", async () => {
  const workflow = await readFile(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      "../../../../.github/workflows/release.yaml",
    ),
    "utf8",
  );

  expect(ghcrOrganization).toBe("corekraft");
  expect(workflow).toContain(`${ghcr}/${ghcrOrganization}/kore/reference`);
});
