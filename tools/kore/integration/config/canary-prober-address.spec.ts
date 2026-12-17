import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository, type Repository } from "../../src/config/index.js";
import { helmTemplateArgs } from "../../src/platform/index.js";

async function proberPageAddress(overlay: string): Promise<string> {
  const repository: Repository = await loadRepository(overlay);
  const prober = repository.catalog.components.find(
    ({ name }) => name === "kore-canary-prober",
  );
  assert.ok(prober, "the prober is a component");
  const baseURL = helmTemplateArgs(repository, prober).find((arg) =>
    arg.startsWith("baseURL="),
  );
  assert.ok(baseURL, `the prober is handed a baseURL on ${overlay}`);
  return baseURL.slice("baseURL=".length);
}

test("on the real nonprod overlay the prober's page is the undercurrent address on the platform organization, the app's real address", async () => {
  assert.equal(
    await proberPageAddress("nonprod"),
    "https://undercurrent.platform.nonprod.corekraft.ca/",
  );
});

test("on the real prod overlay the prober's page is the undercurrent address on the platform organization, the app's real address", async () => {
  assert.equal(
    await proberPageAddress("prod"),
    "https://undercurrent.platform.corekraft.ca/",
  );
});

test("on the real local overlay, where record-organization-host is on, the prober's page is the undercurrent address on the registration's canary organization", async () => {
  assert.equal(
    await proberPageAddress("local"),
    "https://undercurrent.canary.kore.internal/",
  );
});
