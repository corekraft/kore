import assert from "node:assert/strict";
import { test } from "vitest";
import {
  loadRepository,
  type Repository,
} from "../../src/config/index.js";
import { canaryProberValueText } from "../../src/platform/canary-prober-values.js";

test("on the real nonprod overlay the prober's values document carries the undercurrent page address of the nonprod platform organization", async () => {
  const repository: Repository = await loadRepository("nonprod");
  const prober = repository.catalog.components.find(
    ({ name }) => name === "kore-canary-prober",
  );
  assert.ok(prober, "the prober is a component");
  const text = canaryProberValueText(repository, prober);
  assert.ok(text !== undefined, "the prober has values on nonprod");
  assert.equal(
    JSON.parse(text).baseURL,
    "https://undercurrent.platform.nonprod.corekraft.ca/",
  );
});
