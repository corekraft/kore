import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "vitest";
import {
  componentGatedOff,
  loadRepository,
  orderedComponents,
  renderSkipsFlagOffFlag,
  type Component,
  type Repository,
} from "../../src/config/index.js";
import type { Runner } from "../../src/runtime/index.js";
import { platformRender } from "../../src/platform/index.js";

const runner: Runner = {
  async run() {
    return { stdout: "", stderr: "", code: 0 };
  },
};

async function renderOffline(
  environment: string,
  features: (overlay: Record<string, boolean>) => Record<string, boolean>,
) {
  const base = await loadRepository(environment);
  const repository: Repository = {
    ...base,
    environment: {
      ...base.environment,
      features: features({ ...base.environment.features }),
    },
  };
  const output = await mkdtemp(join(tmpdir(), "kore-render-flag-off-"));
  try {
    await platformRender(repository, runner, output, { offline: true });
    const files = (await readdir(output)).sort();
    return {
      environment: repository.environment,
      components: orderedComponents(base.catalog),
      files,
      skipFlag: repository.environment.features?.[renderSkipsFlagOffFlag],
    };
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}

function renderedByMain(
  environment: Repository["environment"],
  components: readonly Component[],
): Component[] {
  const flagDark = [
    "kore-platform-canary",
    "kore-agent-runtime",
    "kore-grants-certificate",
  ];
  return components.filter(
    (component) =>
      !(
        flagDark.includes(component.name) &&
        componentGatedOff(environment, component)
      ),
  );
}

function fileNames(components: readonly Component[]): string[] {
  return components
    .filter((component) => component.kind !== "manifest")
    .map((component) => `${component.name}.yaml`)
    .sort();
}

function everyFlagOffWithSkipOn(): Record<string, boolean> {
  return { [renderSkipsFlagOffFlag]: true };
}

test("the nonprod render with render-skips-flag-off on and every feature off writes no file for a component of a flag-off feature", async () => {
  const { components, files } = await renderOffline("nonprod", () =>
    everyFlagOffWithSkipOn(),
  );
  const flagged = components.filter((c) => c.featureFlag !== undefined);
  assert.ok(flagged.length > 0, "the catalog names flagged components");
  assert.deepEqual(
    files.filter((file) => fileNames(flagged).includes(file)),
    [],
  );
  assert.deepEqual(
    files,
    fileNames(components.filter((c) => c.featureFlag === undefined)),
  );
});

test("the prod render with render-skips-flag-off on and every feature off writes no file for a component of a flag-off feature", async () => {
  const { components, files } = await renderOffline("prod", () =>
    everyFlagOffWithSkipOn(),
  );
  const flagged = components.filter((c) => c.featureFlag !== undefined);
  assert.ok(flagged.length > 0, "the catalog names flagged components");
  assert.deepEqual(
    files.filter((file) => fileNames(flagged).includes(file)),
    [],
  );
  assert.deepEqual(
    files,
    fileNames(components.filter((c) => c.featureFlag === undefined)),
  );
});

test("the nonprod render with the overlay's render-skips-flag-off false writes every component main renders", async () => {
  const { environment, components, files, skipFlag } = await renderOffline(
    "nonprod",
    (overlay) => overlay,
  );
  assert.equal(skipFlag, false, "the nonprod overlay declares the flag false");
  assert.deepEqual(files, fileNames(renderedByMain(environment, components)));
});

test("every environment with grants-service off renders the components main renders", async () => {
  for (const environment of [
    "local",
    "managed-example",
    "nonprod",
    "prod",
    "vps",
  ]) {
    const { environment: loaded, components, files } = await renderOffline(
      environment,
      (overlay) => ({ ...overlay, "grants-service": false }),
    );
    assert.deepEqual(
      files,
      fileNames(renderedByMain(loaded, components)),
      environment,
    );
  }
});

test("the prod render with the overlay's render-skips-flag-off false writes every component main renders", async () => {
  const { environment, components, files, skipFlag } = await renderOffline(
    "prod",
    (overlay) => overlay,
  );
  assert.equal(skipFlag, false, "the prod overlay declares the flag false");
  assert.deepEqual(files, fileNames(renderedByMain(environment, components)));
});
