import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { pinnedBrowserImage } from "../../src/testing/index.js";

test("the sign-in check runs the browser-test image the version catalog pins by digest", async () => {
  const repository = await loadRepository("local");
  assert.equal(repository.versions.images["browser-test"], pinnedBrowserImage);
  assert.match(pinnedBrowserImage, /@sha256:[0-9a-f]{64}$/);
});
