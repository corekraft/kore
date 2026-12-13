import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";

async function readFromRoot(path: string): Promise<string> {
  const { root } = await loadRepository("local");
  return await readFile(join(root, path), "utf8");
}

function job(workflow: string, name: string): string {
  const lines = workflow.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  assert.ok(start >= 0, `release.yaml has no job named ${name}`);
  const next = lines.findIndex(
    (line, index) => index > start && /^ {2}[a-z-]+:$/.test(line),
  );
  return lines.slice(start, next < 0 ? lines.length : next).join("\n");
}

const flag = "release-integration-parallel";

test("the flag is a feature in the catalog and off in every overlay", async () => {
  const catalog = JSON.parse(await readFromRoot("infra/catalog/flags.yaml"));
  const entry = catalog.flags.find(
    (candidate: { name: string }) => candidate.name === flag,
  );
  assert.equal(entry?.kind, "feature");
  for (const environment of ["local", "vps", "managed-example"]) {
    const overlay = JSON.parse(
      await readFromRoot(`infra/environments/${environment}/environment.yaml`),
    );
    assert.equal(overlay.features[flag], false, environment);
  }
});

test("a flag job reads the flag from the vps overlay and refuses a value that is not a boolean", async () => {
  const flagJob = job(
    await readFromRoot(".github/workflows/release.yaml"),
    "release-flag",
  );
  assert.match(flagJob, /infra\/environments\/vps\/environment\.yaml/);
  assert.match(flagJob, new RegExp(`features\\["${flag}"\\]`));
  assert.match(flagJob, /not a boolean/);
  assert.match(flagJob, /parallel=\$value/);
});

test("with the flag off, release-please still waits for integration", async () => {
  const serial = job(
    await readFromRoot(".github/workflows/release.yaml"),
    "release-please",
  );
  assert.match(serial, /needs: \[release-flag, integration\]/);
  assert.match(serial, /needs\.release-flag\.outputs\.parallel != 'true'/);
});

test("with the flag on, release-please starts with integration and does not need it", async () => {
  const parallel = job(
    await readFromRoot(".github/workflows/release.yaml"),
    "release-please-parallel",
  );
  assert.match(parallel, /needs: release-flag/);
  assert.doesNotMatch(parallel, /needs:.*integration/);
  assert.match(parallel, /needs\.release-flag\.outputs\.parallel == 'true'/);
});

test("the signing dispatch follows whichever release-please job ran", async () => {
  const dispatch = job(
    await readFromRoot(".github/workflows/release.yaml"),
    "dispatch",
  );
  assert.match(dispatch, /needs: \[release-please, release-please-parallel\]/);
  assert.match(dispatch, /always\(\)/);
  assert.match(dispatch, /needs\.release-please\.outputs\.release_created/);
  assert.match(
    dispatch,
    /needs\.release-please-parallel\.outputs\.release_created/,
  );
});

test("a failed integration writes the integration-failed asset with its run url on the release it raced", async () => {
  const mark = job(
    await readFromRoot(".github/workflows/release.yaml"),
    "mark-integration-failed",
  );
  assert.match(mark, /needs: \[integration, release-please-parallel\]/);
  assert.match(mark, /needs\.integration\.result == 'failure'/);
  assert.match(
    mark,
    /needs\.release-please-parallel\.outputs\.release_created == 'true'/,
  );
  assert.match(mark, /contents: write/);
  assert.match(mark, /gh release upload/);
  assert.match(mark, /integration-failed/);
  assert.match(
    mark,
    /\$GITHUB_SERVER_URL\/\$GITHUB_REPOSITORY\/actions\/runs\/\$GITHUB_RUN_ID/,
  );
});
