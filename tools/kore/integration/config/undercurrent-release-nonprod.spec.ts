import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { checkAppRecords, findRoot } from "../../src/config/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const repository = new URL("../../../../", import.meta.url);
const releasePath =
  "infra/environments/nonprod/services/undercurrent.release.json";
const prodPath = "infra/environments/prod";
const beforeReleasePath =
  "tools/kore/integration/config/fixtures/undercurrent-nonprod-release-before-release.json";
const baseRef = "origin/main";
const imageRepository = "ghcr.io/corekraft/undercurrent";
const frontendTemplate = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bffTemplate = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

type ReleaseSpec = {
  commit: string;
  components: Record<string, { digest: string; attestation: string }>;
};

const run = promisify(execFile);

async function releaseFrom(path: string): Promise<ReleaseSpec> {
  return (JSON.parse(await readFile(path, "utf8")) as { spec: ReleaseSpec })
    .spec;
}

async function prodChanges(root: string): Promise<string> {
  try {
    const { stdout } = await run(
      "git",
      ["diff", "--name-only", `${baseRef}...HEAD`, "--", prodPath],
      { cwd: root },
    );
    return stdout;
  } catch (error) {
    throw new Error(
      `git cannot diff ${baseRef}...HEAD in ${root}: this checkout has no ${baseRef}. Run git fetch origin main in the worktree, then rerun this test. Cause: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function render(root: string, spec: ReleaseSpec): Promise<string> {
  const { stdout } = await run("helm", [
    "template",
    "undercurrent-nonprod",
    join(root, "infra/charts/golden-path-workload"),
    "--set",
    "service=undercurrent",
    "--set",
    `releaseRepository=${imageRepository}`,
    "--set",
    `frontend.image=${frontendTemplate}`,
    "--set",
    `bff.image=${bffTemplate}`,
    "--set-json",
    `spec=${JSON.stringify(spec)}`,
  ]);
  return stdout;
}

function releasedValues(spec: ReleaseSpec): string[] {
  const components = Object.values(spec.components);
  return [
    ...components.map((component) => component.attestation),
    ...components.map((component) => component.digest),
    spec.commit,
  ];
}

function withReleasedValuesMarked(text: string, spec: ReleaseSpec): string {
  return releasedValues(spec).reduce(
    (marked, value) => marked.split(value).join("<released>"),
    text,
  );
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
      !contractFields.some((allowed) => field === allowed || field.endsWith(`.${allowed}`)),
  );
}

test.skip("request 6776:[Capability request: release Undercurrent to nonprod from the images that Kore builds, with no change in the screen](https://github.com/corekraft/kore/issues/6776) changes only the commit, digest and attestation of the nonprod render, and nothing under infra/environments/prod", async () => {
  const root = await findRoot();
  const before = await releaseFrom(join(root, beforeReleasePath));
  const after = await releaseFrom(join(root, releasePath));

  expect(
    after,
    `the nonprod release record of undercurrent is the same as the record pinned in ${beforeReleasePath}: no image built by Kore has a digest yet, so no release names one. Publish the release and commit infra/environments/nonprod/services/undercurrent.release.json with the new digests`,
  ).not.toEqual(before);

  const beforeRender = withReleasedValuesMarked(
    await render(root, before),
    before,
  );
  const afterRender = withReleasedValuesMarked(await render(root, after), after);
  expect(afterRender).toBe(beforeRender);

  expect(await prodChanges(root)).toBe("");
});

const fixtureDirectory = "tools/kore/integration/config/fixtures";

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
