import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  flagEntry,
  goldenPathAppImagesFlag,
  loadRepository,
  validateRepository,
} from "../../src/config/index.js";

test("on vps, golden-path-app-images turned on while suborg-image-policy is off fails validation, naming the refusal", async () => {
  const base = await loadRepository("vps");
  const repository = {
    ...base,
    environment: {
      ...base.environment,
      features: {
        ...base.environment.features,
        [goldenPathAppImagesFlag]: true,
        "suborg-image-policy": false,
      },
    },
  };
  await assert.rejects(
    validateRepository(repository),
    /golden-path-app-images is on in environment vps, but suborg-image-policy is off/,
  );
});

test("golden-path-app-images is a feature flag for local and vps, requires platform-argocd-delivery, and is off in the local and vps overlays", async () => {
  assert.equal(goldenPathAppImagesFlag, "golden-path-app-images");
  for (const name of ["local", "vps"]) {
    const { environment, flags } = await loadRepository(name);
    assert.equal(environment.features?.[goldenPathAppImagesFlag], false, name);
    assert.ok(
      appliedFlags(flags, name).includes(goldenPathAppImagesFlag),
      name,
    );
    if (name === "local") {
      const entry = flagEntry(flags, goldenPathAppImagesFlag);
      assert.equal(entry?.kind, "feature");
      assert.deepEqual(entry?.applies, ["local", "vps"]);
      assert.deepEqual(entry?.requires, ["platform-argocd-delivery"]);
    }
  }
});

test("managed-example does not name golden-path-app-images, and the manifest does not apply it there", async () => {
  const { environment, flags } = await loadRepository("managed-example");
  assert.equal(environment.features?.[goldenPathAppImagesFlag], undefined);
  assert.equal(
    appliedFlags(flags, "managed-example").includes(goldenPathAppImagesFlag),
    false,
  );
});
