import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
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

type ReleaseSpec = {
  commit: string;
  components: Record<string, { digest: string; attestation: string }>;
};

async function releaseFrom(path: string): Promise<ReleaseSpec> {
  return (JSON.parse(await readFile(path, "utf8")) as { spec: ReleaseSpec })
    .spec;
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

test("the release is not older than the app commit that nonprod runs now", async () => {
  const root = await findRoot();
  const before = await releaseFrom(join(root, beforeReleasePath));
  const after = await releaseFrom(join(root, releasePath));
  expect(sourceCommitAt(root, after.commit)).toBe(before.commit);
});

test("the nonprod release file of undercurrent exists and carries a digest and an attestation for the frontend and the bff", async () => {
  const release = JSON.parse(
    await readFile(new URL(releasePath, repository), "utf8"),
  ) as {
    metadata: { name: string };
    spec: {
      components: Record<string, { digest: string; attestation: string }>;
    };
  };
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
