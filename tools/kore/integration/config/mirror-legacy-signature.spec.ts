import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

async function mirrorJob(): Promise<string> {
  const workflow = await readFile(
    join(await findRoot(), ".github/workflows/release.yaml"),
    "utf8",
  );
  const start = workflow.indexOf("\n  mirror:\n");
  const end = workflow.indexOf("\n  attach-lock:\n");
  assert.ok(start >= 0, "the release workflow has no mirror job");
  assert.ok(end > start, "the mirror job has no attach-lock job after it");
  return workflow.slice(start, end);
}

test("the mirror job signs each mirror image in the legacy .sig form under the release identity, since the image policy reads only that form", async () => {
  assert.match(
    await mirrorJob(),
    /mise exec -- cosign sign --yes --new-bundle-format=false --use-signing-config=false "\$MIRROR\/\$name@\$digest"/,
  );
});

test("the mirror job writes the legacy .sig form after the bundle signature of the same mirror image", async () => {
  const job = await mirrorJob();
  const bundle = job.indexOf(
    'mise exec -- cosign sign --yes "$MIRROR/$name@$digest"',
  );
  const legacy = job.indexOf(
    'mise exec -- cosign sign --yes --new-bundle-format=false --use-signing-config=false "$MIRROR/$name@$digest"',
  );
  assert.ok(bundle >= 0, "the mirror job has no bundle signature");
  assert.ok(
    legacy > bundle,
    "the legacy signature is missing or comes before the bundle signature",
  );
});
