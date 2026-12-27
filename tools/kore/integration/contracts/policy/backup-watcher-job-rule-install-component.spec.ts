import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../../src/config/index.js";

const flag = "backup-watcher-job-rule";

const template = "kore-backup-watcher-job-template";
const constraint = "kore-backup-watcher-job-constraint";

const request =
  "Capability request: install components kore-backup-watcher-job-template and kore-backup-watcher-job-constraint in the catalog (filed after the pull request for this step opens)";

test.skip(`the catalog components ${template} and ${constraint} in infra/catalog/components.yaml both carry the flag ${flag}, once ${request} lands`, async () => {
  const { catalog } = await loadRepository("local");
  for (const name of [template, constraint]) {
    const component = catalog.components.find(
      (candidate) => candidate.name === name,
    );
    assert.ok(
      component,
      `no component named ${name} in infra/catalog/components.yaml: add it`,
    );
    assert.equal(
      component.featureFlag,
      flag,
      `${name} must carry featureFlag ${flag}`,
    );
  }
});

test.skip(`the constraint component ${constraint} depends on gatekeeper and on ${template}, once ${request} lands`, async () => {
  const { catalog } = await loadRepository("local");
  const component = catalog.components.find(
    (candidate) => candidate.name === constraint,
  );
  assert.ok(
    component,
    `no component named ${constraint} in infra/catalog/components.yaml: add it`,
  );
  assert.ok(
    component.dependencies.includes("gatekeeper"),
    `${constraint} must depend on gatekeeper`,
  );
  assert.ok(
    component.dependencies.includes(template),
    `${constraint} must depend on ${template}`,
  );
});
