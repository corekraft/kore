import assert from "node:assert/strict";
import { test } from "vitest";
import { imageListErrors } from "../../src/config/approved.js";
import { componentValues, loadRepository } from "../../src/config/index.js";
import { checkRecovery } from "../../src/ops/recovery.js";

const DISK_LAYER = "infra/environments/vps/values/prometheus-disk-alerts.yaml";

test("vps loads with prometheus-disk-alerts off: its disk layer is left out of the prometheus values, and the mirror and recovery checks pass", async () => {
  const repository = await loadRepository("vps");
  const prometheus = repository.catalog.components.find(
    (component) => component.name === "prometheus",
  );
  assert.ok(prometheus, "prometheus is a catalog component");
  assert.equal(
    repository.environment.features?.["prometheus-disk-alerts"],
    false,
  );
  assert.ok(
    repository.environment.componentValues?.prometheus?.includes(DISK_LAYER),
    "the vps overlay lists the disk layer under prometheus",
  );
  assert.equal(
    componentValues(repository, prometheus).includes(DISK_LAYER),
    false,
  );
  assert.deepEqual(await imageListErrors(repository), []);
  assert.deepEqual((await checkRecovery(repository)).problems, []);
});
