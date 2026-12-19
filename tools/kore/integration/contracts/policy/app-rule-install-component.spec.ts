import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../../src/config/index.js";

const flag = "app-admission-rule";

const request =
  "[Capability request: install component for the app-scoped admission rule family in the catalog](https://github.com/corekraft/kore/issues/6757)";

test.skip(`the catalog component of the app-scoped admission rule family in infra/catalog/components.yaml names its owner, its source and its flag app-admission-rule, and its readiness names the constraint object, once ${request} lands`, async () => {
  const { catalog } = await loadRepository("local");
  const component = catalog.components.find(
    (candidate) => candidate.featureFlag === flag,
  );
  assert.ok(
    component,
    `no component in infra/catalog/components.yaml has featureFlag ${flag}: add the install component of the app-scoped rule family`,
  );
  assert.ok(
    component.owner,
    `${component.name} has no owner: declare one in infra/catalog/components.yaml`,
  );
  assert.ok(
    component.source,
    `${component.name} has no source: declare where its constraint template comes from`,
  );
  assert.ok(
    component.readiness.some((entry) => /constraint/i.test(entry)),
    `${component.name} readiness does not name the constraint object: add it to readiness`,
  );
});
