import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { componentValues, loadRepository } from "../../src/config/index.js";

const signalsValues = "infra/observability/config/values-alerts.yaml";
const telemetryValues = "infra/observability/config/values.yaml";
const component = "kore-observability-config";

test("the Signals and alerts values file holds the two disk thresholds, 85 and 90 percent, and nothing else", async () => {
  const repository = await loadRepository("local");
  const layer = JSON.parse(
    await readFile(join(repository.root, signalsValues), "utf8"),
  );
  assert.deepEqual(layer, {
    disk: { volumeFillPercent: 85, nodeFilesystemCriticalPercent: 90 },
  });
});

test("the Telemetry values file keeps no disk threshold, so the thresholds have one owner", async () => {
  const repository = await loadRepository("local");
  const text = await readFile(join(repository.root, telemetryValues), "utf8");
  assert.doesNotMatch(text, /^disk:/m);
  assert.match(text, /^tracing:/m);
});

test("the catalog gives the observability chart the Signals values file, so a kore render loads the thresholds", async () => {
  const repository = await loadRepository("local");
  const found = repository.catalog.components.find(
    ({ name }) => name === component,
  );
  assert.ok(found, `${component} is a catalog component`);
  assert.ok(
    componentValues(repository, found).includes(signalsValues),
    "the observability chart's values name the Signals values file",
  );
});
