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

test("the mirror job reads the mirror-legacy-signature flag from the vps overlay and fails on a value that is not a boolean", async () => {
  const job = await mirrorJob();
  assert.match(job, /overlay="infra\/environments\/vps\/environment\.yaml"/);
  assert.match(
    job,
    /jq -r '\.features\["mirror-legacy-signature"\] \| if type == "boolean" then tostring else error\("not a boolean"\) end' "\$overlay"/,
  );
  assert.match(job, /exit 1/);
});

test("the mirror job writes the legacy .sig form and checks its tag only when the flag is true", async () => {
  assert.match(
    await mirrorJob(),
    /if \[ "\$MIRROR_LEGACY_SIGNATURE" = "true" \]; then\n\s+TUF_ROOT="\$tuf_root" mise exec -- cosign sign --yes --new-bundle-format=false --use-signing-config=false "\$MIRROR\/\$name@\$digest"\n\s+mise exec -- crane manifest "\$MIRROR\/\$name:sha256-\$\{digest#sha256:\}\.sig" > \/dev\/null\n\s+fi/,
  );
});

test("the mirror job writes the legacy .sig form after the bundle signature of the same mirror image", async () => {
  const job = await mirrorJob();
  const bundle = job.indexOf(
    'mise exec -- cosign sign --yes "$MIRROR/$name@$digest"',
  );
  const legacy = job.indexOf(
    'TUF_ROOT="$tuf_root" mise exec -- cosign sign --yes --new-bundle-format=false --use-signing-config=false "$MIRROR/$name@$digest"',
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
