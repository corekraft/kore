import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { renderDelivery } from "../platform-config-delivery-project-support.js";

test("with applied-revision-header off, the offline delivery render of nonprod sets no appliedRevision parameter", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(
    repository.environment.features?.["applied-revision-header"],
    false,
  );
  const { docs } = await renderDelivery(repository);
  assert.doesNotMatch(docs.join("\n"), /appliedRevision/);
});

test.skip("Capability request: kore-config-delivery passes the applied chart digest and the kore commit to kore-platform-config, behind applied-revision-header (https://github.com/corekraft/kore/issues/6250): with applied-revision-header on, only the kore-platform-config Application sets the appliedRevision parameter", async () => {
  const base = await loadRepository("nonprod");
  const repository: Repository = {
    ...base,
    environment: {
      ...base.environment,
      features: {
        ...base.environment.features,
        "applied-revision-header": true,
      },
    },
  };
  const { docs } = await renderDelivery(repository);
  const applications = docs.filter((doc) => /^kind: Application$/m.test(doc));
  const withParameter = applications.filter((doc) =>
    /name: appliedRevision/.test(doc),
  );
  assert.equal(withParameter.length, 1, "exactly one Application sets it");
  assert.match(withParameter[0]!, /kore-platform-config/);
  assert.match(withParameter[0]!, /\$ARGOCD_APP_REVISION@/);
});
