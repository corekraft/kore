import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../config/index.js";

const flag = "agentgateway-data-plane-metrics";
const bypassFlag = "agentgateway-data-plane-scrape-bypass";

test("local turns the data-plane metrics flag on after its live run, and every other overlay declares it off", async () => {
  assert.equal(
    (await loadRepository("local")).environment.features?.[flag],
    true,
  );
  for (const name of ["vps", "managed-example"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.[flag],
      false,
      `${name} declares the flag off`,
    );
  }
});

test("local turns the scrape-bypass flag on after its live run, and every other overlay declares it off", async () => {
  assert.equal(
    (await loadRepository("local")).environment.features?.[bypassFlag],
    true,
  );
  for (const name of ["vps", "managed-example"]) {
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
