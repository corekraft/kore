import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { checkAppRecords, findRoot } from "../../src/config/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const repository = new URL("../../../../", import.meta.url);
const releasePath =
  "infra/environments/nonprod/services/undercurrent.release.json";
const beforeReleasePath =
  "tools/kore/integration/config/fixtures/undercurrent-nonprod-release-before-release.json";
const fixtureDirectory = "tools/kore/integration/config/fixtures";
const undercurrentRepository = "https://github.com/corekraft/undercurrent.git";

type ReleaseSpec = {
  commit: string;
  components: Record<string, { digest: string; attestation: string }>;
};

type ServiceRelease = { metadata: { name: string }; spec: ReleaseSpec };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isReleaseSpec(value: unknown): value is ReleaseSpec {
  if (!isRecord(value) || typeof value["commit"] !== "string") {
    return false;
  }
  const components = value["components"];
  return (
    isRecord(components) &&
    Object.values(components).every(
      (component) =>
        isRecord(component) &&
        typeof component["digest"] === "string" &&
        typeof component["attestation"] === "string",
    )
  );
}

function isServiceRelease(value: unknown): value is ServiceRelease {
  if (!isRecord(value)) {
    return false;
  }
  const metadata = value["metadata"];
  return (
    isRecord(metadata) &&
    typeof metadata["name"] === "string" &&
    isReleaseSpec(value["spec"])
  );
}

async function serviceReleaseFrom(path: string): Promise<ServiceRelease> {
  const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
  if (!isServiceRelease(parsed)) {
    throw new Error(
      `${path} must hold a ServiceRelease with metadata.name, spec.commit and spec.components, each component with a digest and an attestation. To fix: correct the file, then rerun this spec`,
    );
  }
  return parsed;
}

async function releaseFrom(path: string): Promise<ReleaseSpec> {
  return (await serviceReleaseFrom(path)).spec;
}

function gitIn(root: string, args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=spec",
      "-c",
      "user.email=spec@example.invalid",
      "-c",
      "commit.gpgSign=false",
      ...args,
    ],
    { cwd: root, encoding: "utf8", env: cleanGitEnv() },
  ).trim();
}

function exitStatusOf(error: unknown): number | undefined {
  if (isRecord(error) && typeof error["status"] === "number") {
    return error["status"];
  }
  return undefined;
}

function isSameOrAncestor(root: string, older: string, newer: string): boolean {
  if (older === newer) {
    return true;
  }
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", older, newer], {
      cwd: root,
      stdio: "ignore",
      env: cleanGitEnv(),
    });
    return true;
  } catch (error) {
    if (exitStatusOf(error) === 1) {
      return false;
    }
    throw error;
  }
}

function fetchUndercurrentCommitIfMissing(root: string, commit: string): void {
  if (hasCommit(root, commit)) {
    return;
  }
  try {
    execFileSync(
      "git",
      ["fetch", "--no-tags", "--depth=200", undercurrentRepository, commit],
      { cwd: root, stdio: "pipe", env: cleanGitEnv() },
    );
  } catch {
    throw new Error(
      `Commit ${commit} of corekraft/undercurrent is missing from this clone, and fetching it from ${undercurrentRepository} failed. Check the network access of this machine, then rerun this spec.`,
    );
  }
}

function cleanGitEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && !name.startsWith("GIT_")) {
      env[name] = value;
    }
  }
  return env;
}

function hasCommit(root: string, commit: string): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", commit], {
      cwd: root,
      stdio: "ignore",
      env: cleanGitEnv(),
    });
    return true;
  } catch {
    return false;
  }
}

function fetchCommitIfMissing(root: string, commit: string): void {
  if (hasCommit(root, commit)) {
    return;
  }
  try {
    execFileSync("git", ["fetch", "--depth=1", "origin", commit], {
      cwd: root,
      stdio: "pipe",
      env: cleanGitEnv(),
    });
  } catch {
    throw new Error(
      `Commit ${commit} is missing from this clone, and fetching it from origin failed. Run \`git fetch --unshallow origin\` in ${root}, then rerun this spec.`,
    );
  }
}

function sourceCommitAt(root: string, commit: string): string | null {
  fetchCommitIfMissing(root, commit);
  let text: string;
  try {
    text = execFileSync(
      "git",
      ["show", `${commit}:tools/undercurrent-byte-check/check.mjs`],
      { cwd: root, encoding: "utf8", env: cleanGitEnv() },
    );
  } catch {
    return null;
  }
  const match = /const source = \{[\s\S]*?commit: "([0-9a-f]{40})"/.exec(text);
  return match?.[1] ?? null;
}

const contractFields = ["commit", "digest", "attestation"];

function fieldsOf(spec: ReleaseSpec): Record<string, string> {
  const fields: Record<string, string> = { commit: spec.commit };
  for (const [name, component] of Object.entries(spec.components)) {
    fields[`${name}.digest`] = component.digest;
    fields[`${name}.attestation`] = component.attestation;
    fields[`${name}.repository`] = component.attestation.slice(
      0,
      component.attestation.lastIndexOf(`/${name}@`),
    );
  }
  return fields;
}

function changedFields(before: ReleaseSpec, after: ReleaseSpec): string[] {
  const from = fieldsOf(before);
  const to = fieldsOf(after);
  return Object.keys({ ...from, ...to })
    .filter((field) => from[field] !== to[field])
    .sort();
}

function outsideContract(changed: string[]): string[] {
  return changed.filter(
    (field) =>
      !contractFields.some(
        (allowed) => field === allowed || field.endsWith(`.${allowed}`),
      ),
  );
}

test("a release that changes only the commit, digest and attestation is inside the contract", async () => {
  const root = await findRoot();
  const before = await releaseFrom(join(root, beforeReleasePath));
  const after = await releaseFrom(
    join(root, fixtureDirectory, "undercurrent-nonprod-release-new-build.json"),
  );
  const changed = changedFields(before, after);
  expect(changed).toEqual([
    "bff.attestation",
    "bff.digest",
    "commit",
    "frontend.attestation",
    "frontend.digest",
  ]);
  expect(outsideContract(changed)).toEqual([]);
});

test("a release that changes the image repository is outside the contract, so the contract rejects it", async () => {
  const root = await findRoot();
  const before = await releaseFrom(join(root, beforeReleasePath));
  const after = await releaseFrom(
    join(root, fixtureDirectory, "undercurrent-nonprod-release-new-repository.json"),
  );
  const changed = changedFields(before, after);
  expect(changed).toEqual([
    "bff.attestation",
    "bff.repository",
    "frontend.attestation",
    "frontend.repository",
  ]);
  expect(outsideContract(changed)).toEqual(["bff.repository", "frontend.repository"]);
});

test("the committed nonprod release of undercurrent changes only the commit, digest and attestation of each image", async () => {
  const root = await findRoot();
  const before = await releaseFrom(join(root, beforeReleasePath));
  const after = await releaseFrom(join(root, releasePath));
  const changed = changedFields(before, after);
  expect(changed).toEqual([
    "bff.attestation",
    "bff.digest",
    "commit",
    "frontend.attestation",
    "frontend.digest",
  ]);
  expect(outsideContract(changed)).toEqual([]);
});

test("the old release commit is an ancestor of the byte-check source commit of the new release, or the same commit", async () => {
  const root = await findRoot();
  const before = await releaseFrom(join(root, beforeReleasePath));
  const after = await releaseFrom(join(root, releasePath));
  const source = sourceCommitAt(root, after.commit);
  if (source === null) {
    throw new Error(
      `${releasePath} names commit ${after.commit}, whose byte-check file names no source commit. To fix: point spec.commit at a commit that holds tools/undercurrent-byte-check/check.mjs with its source record, then rerun this spec`,
    );
  }
  fetchUndercurrentCommitIfMissing(root, before.commit);
  fetchUndercurrentCommitIfMissing(root, source);
  expect(isSameOrAncestor(root, before.commit, source)).toBe(true);
});

test("an older commit is the same commit as itself and an ancestor of a later commit, and a commit on another line is not an ancestor", async () => {
  const root = await mkdtemp(join(tmpdir(), "undercurrent-ancestry-"));
  try {
    gitIn(root, ["init", "--quiet"]);
    gitIn(root, ["commit", "--quiet", "--allow-empty", "-m", "first"]);
    const older = gitIn(root, ["rev-parse", "HEAD"]);
    gitIn(root, ["commit", "--quiet", "--allow-empty", "-m", "second"]);
    const newer = gitIn(root, ["rev-parse", "HEAD"]);
    gitIn(root, ["checkout", "--quiet", "-b", "side", older]);
    gitIn(root, ["commit", "--quiet", "--allow-empty", "-m", "side"]);
    const side = gitIn(root, ["rev-parse", "HEAD"]);

    expect(isSameOrAncestor(root, older, older)).toBe(true);
    expect(isSameOrAncestor(root, older, newer)).toBe(true);
    expect(isSameOrAncestor(root, side, newer)).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the nonprod release file of undercurrent exists and carries a digest and an attestation for the frontend and the bff", async () => {
  const release = await serviceReleaseFrom(
    fileURLToPath(new URL(releasePath, repository)),
  );
  expect(release.metadata.name).toBe("undercurrent");
  expect(Object.keys(release.spec.components).sort()).toEqual([
    "bff",
    "frontend",
  ]);
  for (const component of Object.values(release.spec.components)) {
    expect(component.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(component.attestation).toMatch(
      /^ghcr\.io\/corekraft\/undercurrent\/(frontend|bff)@sha256:[0-9a-f]{64}$/,
    );
  }
});

test("the release files of nonprod pass the ServiceRelease schema, with no errors and no warnings", async () => {
  expect(
    await checkAppRecords({
      root: fileURLToPath(repository),
      environment: "nonprod",
      runner: new ProcessRunner(),
      yqVersion: "4.54.2",
      helmVersion: "4.3.1",
    }),
  ).toEqual({ errors: [], warnings: [] });
});
