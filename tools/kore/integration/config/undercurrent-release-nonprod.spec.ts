import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { checkAppRecords, findRoot } from "../../src/config/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const repository = new URL("../../../../", import.meta.url);
const fixtureDirectory = "tools/kore/integration/config/fixtures";
const nonprodReleasePath =
  "infra/environments/nonprod/services/undercurrent.release.json";
const nonprodBeforeReleasePath = `${fixtureDirectory}/undercurrent-nonprod-release-before-release.json`;
const prodReleasePath =
  "infra/environments/prod/services/undercurrent.release.json";
const prodBeforeReleasePath = `${fixtureDirectory}/undercurrent-prod-release-before-release.json`;

const releaseSets = [
  {
    environment: "nonprod",
    releasePath: nonprodReleasePath,
    beforeReleasePath: nonprodBeforeReleasePath,
    previousReleaseCommit: "d21906d6fb2db960f6f0e456bd18222f57be843e",
    committed: {
      commit: "7daee1d0a915f2bbf679859a9e2f046320099170",
      components: {
        frontend: {
          digest:
            "sha256:72f891d56cf318635b9a2d8b1f23cd82a46d27b5971c2120d291d0ff1d5386dc",
          attestation:
            "ghcr.io/corekraft/undercurrent/frontend@sha256:7616e8c944df64f704e38a2e3795a81f3244c9fc8a014bb6ed5db7f91c8cae6e",
        },
        bff: {
          digest:
            "sha256:af1765bb87edac0d2e06eebd61754f52d725b2035deb541f8a76b53fdb3ff344",
          attestation:
            "ghcr.io/corekraft/undercurrent/bff@sha256:06643cbfe5aa435e57ab9b5dbc78253e3dc60ea1b9336299dbe9d36a075f0723",
        },
      },
    },
  },
  {
    environment: "prod",
    releasePath: prodReleasePath,
    beforeReleasePath: prodBeforeReleasePath,
    previousReleaseCommit: "2834ba59c1ec9022b9768e397ecef5e77bd2d9a8",
    committed: {
      commit: "25ce6d43d005614d6383414c423ccf8432c5b383",
      components: {
        frontend: {
          digest:
            "sha256:1113a1b6f865bf73ed035198d50a8529ce871a67dc74a9f7adbe30613829e396",
          attestation:
            "ghcr.io/corekraft/undercurrent/frontend@sha256:cc489e7c4ea8feeeebe38ac52a88f5d6e5a57e2c79a9f37e94e5dfb7d20fa27a",
        },
        bff: {
          digest:
            "sha256:84b792724c8771d1c23f7c342460452ca2b421df2b6167729f7cf1939c337635",
          attestation:
            "ghcr.io/corekraft/undercurrent/bff@sha256:c70e6904052aeeccc6338f19149436b1938e038aa14977af9dd27544df9b8936",
        },
      },
    },
  },
] as const;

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

function isShallowRepository(root: string): boolean {
  return gitIn(root, ["rev-parse", "--is-shallow-repository"]) === "true";
}

function fetchCommitHistory(root: string, commit: string): void {
  const shallow = isShallowRepository(root);
  if (!shallow && hasCommit(root, commit)) {
    return;
  }
  const fetchArgs = [
    "fetch",
    ...(shallow ? ["--unshallow"] : []),
    "--no-tags",
    "--filter=blob:none",
    "origin",
    commit,
  ];
  const fetched = spawnSync("git", fetchArgs, {
    cwd: root,
    env: cleanGitEnv(),
  });
  if (fetched.status !== 0 || !hasCommit(root, commit)) {
    throw new Error(
      `Fetching the history of commit ${commit} from origin did not complete: ${String(fetched.stderr).trim()}. Run \`git ${fetchArgs.join(" ")}\` in ${root}, then rerun this spec.`,
    );
  }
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
  const before = await releaseFrom(join(root, nonprodBeforeReleasePath));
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
  const before = await releaseFrom(join(root, nonprodBeforeReleasePath));
  const after = await releaseFrom(
    join(
      root,
      fixtureDirectory,
      "undercurrent-nonprod-release-new-repository.json",
    ),
  );
  const changed = changedFields(before, after);
  expect(changed).toEqual([
    "bff.attestation",
    "bff.repository",
    "frontend.attestation",
    "frontend.repository",
  ]);
  expect(outsideContract(changed)).toEqual([
    "bff.repository",
    "frontend.repository",
  ]);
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

for (const {
  environment,
  releasePath,
  beforeReleasePath,
  previousReleaseCommit,
  committed,
} of releaseSets) {
  test(`the committed ${environment} release of undercurrent changes only the commit, digest and attestation of each image`, async () => {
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
    expect(after).toEqual(committed);
  });

  test(`the old ${environment} release commit is the same commit as, or an ancestor of, the committed ${environment} release commit in the history of kore`, async () => {
    const root = await findRoot();
    const after = await releaseFrom(join(root, releasePath));
    fetchCommitHistory(root, previousReleaseCommit);
    fetchCommitHistory(root, after.commit);
    expect(isSameOrAncestor(root, previousReleaseCommit, after.commit)).toBe(true);
  });

  test(`the ${environment} release file of undercurrent exists and carries a digest and an attestation for the frontend and the bff`, async () => {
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

  test(`the release files of ${environment} pass the ServiceRelease schema, with no errors and no warnings`, async () => {
    expect(
      await checkAppRecords({
        root: fileURLToPath(repository),
        environment,
        runner: new ProcessRunner(),
        yqVersion: "4.54.2",
        helmVersion: "4.3.1",
      }),
    ).toEqual({ errors: [], warnings: [] });
  });
}
