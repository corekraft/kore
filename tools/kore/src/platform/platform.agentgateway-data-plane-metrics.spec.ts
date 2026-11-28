import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../config/index.js";

// Docs: docs/operations/agentgateway-data-plane-series.md (issue #1514, #2118, ADR 0174)

const flag = "agentgateway-data-plane-metrics";
const bypassFlag = "agentgateway-data-plane-scrape-bypass";

test("every overlay declares the data-plane metrics flag, off, until a live run records its series", async () => {
  for (const name of ["local", "vps", "managed-example"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.[flag],
      false,
      `${name} declares the flag off`,
    );
  }
});

test("every overlay declares the scrape-bypass flag, off, until a live run records its outcome", async () => {
  for (const name of ["local", "vps", "managed-example"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.[bypassFlag],
      false,
      `${name} declares the scrape-bypass flag off`,
    );
  }
});

test("the scrape-bypass flag requires the metrics flag, so it turns on only after the metrics it bypasses for", async () => {
  const { flags } = await loadRepository("local");
  const entry = flags.flags.find(({ name }) => name === bypassFlag);
  assert.deepEqual(entry?.requires, [flag]);
});
