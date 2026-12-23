import assert from "node:assert/strict";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  assertReleaseAutomationImage,
  imageForApplication,
  loadImageLock,
} from "../../src/images/index.js";

test("kore app up refuses the grants entry of the committed lock on a release path: its signer is the local key, not release automation", async () => {
  const lock = await loadImageLock(await findRoot());
  const image = imageForApplication(lock, "grants");
  assert.equal(image.signer, "local-kore-key");
  assert.throws(
    () => assertReleaseAutomationImage("grants", image),
    /the image lock entry for grants is signed by local-kore-key, which is not release automation.*--image-lock/s,
  );
});
