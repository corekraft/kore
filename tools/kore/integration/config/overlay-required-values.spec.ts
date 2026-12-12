import assert from "node:assert/strict";
import { test } from "vitest";
import { enabledComponents, loadRepository } from "../../src/config/index.js";
import { platformRender } from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const renderTimeout = 600_000;

for (const name of ["nonprod", "prod"]) {
  test(
    `the ${name} overlay renders every component the platform installs with each required value set`,
    async () => {
      const repository = await loadRepository(name);
      const installed = {
        ...repository,
        catalog: {
          ...repository.catalog,
          components: enabledComponents(repository),
        },
      };
      await assert.doesNotReject(
        platformRender(installed, new ProcessRunner(), undefined, {
          offline: true,
        }),
      );
    },
    renderTimeout,
  );
}
