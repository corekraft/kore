import assert from "node:assert/strict";
import { test } from "vitest";
import {
  componentValues,
  flagEntry,
  loadRepository,
} from "../../src/config/index.js";
import { rejectionOf } from "./flag-manifest-support.js";

const flag = "observability-query-data";
const environments = ["vps", "nonprod", "prod"];

test("observability-query-data is a feature flag that applies to vps, nonprod and prod", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, environments);
});

test("each overlay sets observability-query-data off and passes validation, and Helm gets no query-data values file", async () => {
  for (const name of environments) {
    const repository = await loadRepository(name);
    assert.equal(repository.environment.features?.[flag], false, name);
    assert.equal(await rejectionOf(repository), "", name);
    const files = repository.catalog.components
      .filter(({ name: component }) =>
        ["prometheus", "grafana"].includes(component),
      )
      .flatMap((component) => componentValues(repository, component));
    assert.deepEqual(
      files.filter((path) => path.includes("query-data")),
      [],
      name,
    );
  }
});
