import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  flagEntry,
  goldenPathAppImagesFlag,
  loadRepository,
} from "../../src/config/index.js";

test("golden-path-app-images is a feature flag for local alone, requires platform-argocd-delivery, and is off in the local overlay", async () => {
  assert.equal(goldenPathAppImagesFlag, "golden-path-app-images");
  const { environment, flags } = await loadRepository("local");
  assert.equal(environment.features?.[goldenPathAppImagesFlag], false);
  const entry = flagEntry(flags, goldenPathAppImagesFlag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, ["local"]);
  assert.deepEqual(entry?.requires, ["platform-argocd-delivery"]);
  assert.ok(appliedFlags(flags, "local").includes(goldenPathAppImagesFlag));
});

test("no overlay other than local names golden-path-app-images, and the manifest applies it to no other overlay", async () => {
  for (const name of ["vps", "managed-example"]) {
    const { environment, flags } = await loadRepository(name);
    assert.equal(
      environment.features?.[goldenPathAppImagesFlag],
      undefined,
      name,
    );
    assert.equal(
      appliedFlags(flags, name).includes(goldenPathAppImagesFlag),
      false,
      name,
    );
  }
});
