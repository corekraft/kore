import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import {
  loadRepository,
  orderedComponents,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import type { Runner } from "../../src/runtime/index.js";
import { platformRender } from "../../src/platform/render.js";

const runner: Runner = {
  async run() {
    return { stdout: "", stderr: "", code: 0 };
  },
};

async function renderWithEveryFlagOff(environment: string) {
  const base = await loadRepository(environment);
  const features = Object.fromEntries(
    Object.keys(base.environment.features ?? {}).map((flag) => [flag, false]),
  );
  const repository: Repository = {
    ...base,
    environment: { ...base.environment, features },
  };
  const output = await mkdtemp(join(tmpdir(), "kore-render-flag-off-"));
  try {
    await platformRender(repository, runner, output, { offline: true });
    const files = (await readdir(output)).sort();
    const components = orderedComponents(base.catalog);
    return { components, files };
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}

function fileNames(components: readonly Component[]): string[] {
  return components
    .filter((component) => component.kind !== "manifest")
    .map((component) => `${component.name}.yaml`)
    .sort();
}

function assertOnlyUnflaggedFiles(
  components: readonly Component[],
  files: readonly string[],
): void {
  const flagged = components.filter(
    (component) => component.featureFlag !== undefined,
  );
  assert.ok(
    flagged.length > 0,
    "the catalog names flagged components, so the check is not vacuous",
  );
  const flaggedFiles = fileNames(flagged);
  assert.deepEqual(
    files.filter((file) => flaggedFiles.includes(file)),
    [],
    "no component of a flag-off feature is written",
  );
  assert.deepEqual(
    files,
    fileNames(
      components.filter((component) => component.featureFlag === undefined),
    ),
  );
}

test("the nonprod render with every flag off writes no file for a component of a flag-off feature", async () => {
  const { components, files } = await renderWithEveryFlagOff("nonprod");
  assertOnlyUnflaggedFiles(components, files);
});

test("the prod render with every flag off writes no file for a component of a flag-off feature", async () => {
  const { components, files } = await renderWithEveryFlagOff("prod");
  assertOnlyUnflaggedFiles(components, files);
});
