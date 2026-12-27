import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../config/index.js";

const loaded = new Map<string, ReturnType<typeof loadRepository>>();
function repositoryNamed(name: string): ReturnType<typeof loadRepository> {
  let repository = loaded.get(name);
  if (repository === undefined) {
    repository = loadRepository(name);
    loaded.set(name, repository);
  }
  return repository;
}

const flag = "agentgateway-data-plane-metrics";
const bypassFlag = "agentgateway-data-plane-scrape-bypass";

test("local turns the data-plane metrics flag on after its live run, and every other overlay declares it off", async () => {
  assert.equal(
    (await repositoryNamed("local")).environment.features?.[flag],
    true,
  );
  for (const name of ["vps", "managed-example"]) {
    const repository = await repositoryNamed(name);
    assert.equal(
      repository.environment.features?.[flag],
      false,
      `${name} declares the flag off`,
    );
  }
});

test("local turns the scrape-bypass flag on after its live run, and every other overlay declares it off", async () => {
  assert.equal(
    (await repositoryNamed("local")).environment.features?.[bypassFlag],
    true,
  );
  for (const name of ["vps", "managed-example"]) {
    const repository = await repositoryNamed(name);
    assert.equal(
      repository.environment.features?.[bypassFlag],
      false,
      `${name} declares the scrape-bypass flag off`,
    );
  }
});

test("the scrape-bypass flag requires the metrics flag, so it turns on only after the metrics it bypasses for", async () => {
  const { flags } = await repositoryNamed("local");
  const entry = flags.flags.find(({ name }) => name === bypassFlag);
  assert.deepEqual(entry?.requires, [flag]);
});
