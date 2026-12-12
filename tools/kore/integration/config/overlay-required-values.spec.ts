import assert from "node:assert/strict";
import { test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import { platformRender } from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const renderTimeout = 600_000;

for (const name of ["nonprod", "prod"]) {
  test(
    `the ${name} overlay renders every platform component with each required value set`,
    async () => {
      const repository = await loadRepository(name);
      await assert.doesNotReject(
        platformRender(repository, new ProcessRunner(), undefined, {
          offline: true,
        }),
      );
    },
    renderTimeout,
  );
}
