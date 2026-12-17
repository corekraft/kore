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
  assert.ok(
    start >= 0,
    "No mirror job in .github/workflows/release.yaml. Restore the job that starts with `  mirror:`.",
  );
  assert.ok(
    end > start,
    "No attach-lock job after the mirror job in .github/workflows/release.yaml. Keep the job order: mirror, then attach-lock.",
  );
  return workflow.slice(start, end);
}

test("the mirror job signs each mirror image in the legacy .sig form under the release identity, since the image policy reads only that form", async () => {
  assert.match(
    await mirrorJob(),
    /mise exec -- cosign sign --yes --new-bundle-format=false --use-signing-config=false "\$MIRROR\/\$name@\$digest"/,
  );
});

test("the mirror job checks that the legacy .sig tag resolves after it writes it, so a missing signature fails the job", async () => {
  assert.match(
    await mirrorJob(),
    /mise exec -- crane manifest "\$MIRROR\/\$name:sha256-\$\{digest#sha256:\}\.sig" > \/dev\/null/,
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
  assert.ok(
    bundle >= 0,
    'The mirror job has no bundle signature. Restore `mise exec -- cosign sign --yes "$MIRROR/$name@$digest"`.',
  );
  assert.ok(
    legacy > bundle,
    "The mirror job has no legacy signature after the bundle signature. Add `cosign sign --yes --new-bundle-format=false --use-signing-config=false` on the same digest after the bundle line.",
  );
});
