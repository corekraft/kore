import assert from "node:assert/strict";
import { test } from "vitest";
import {
  type Component,
  enabledComponents,
  loadRepository,
} from "../../src/config/index.js";
import { platformRender } from "../../src/platform/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

const renderTimeout = 600_000;

const mirrorValuesOn = { features: { "overlay-mirror-values": true } };

const componentsThatNeedTheTemplateLock: ReadonlySet<string> = new Set([
  "kore-golden-path-delivery",
]);

function withoutTemplateLockComponents(
  components: readonly Component[],
): Component[] {
  const excluded = new Set(componentsThatNeedTheTemplateLock);
  for (let grew = true; grew; ) {
    grew = false;
    for (const component of components) {
      if (
        !excluded.has(component.name) &&
        component.dependencies.some((dependency) => excluded.has(dependency))
      ) {
        excluded.add(component.name);
        grew = true;
      }
    }
  }
  return components.filter((component) => !excluded.has(component.name));
}

for (const name of ["nonprod", "prod"]) {
  test(
    `the ${name} overlay renders every component the platform installs with each required value set, except the components that need the template lock and the components that depend on them, which platform up supplies at run time`,
    async () => {
      const repository = await loadRepository(name, undefined, mirrorValuesOn);
      const installed = {
        ...repository,
        catalog: {
          ...repository.catalog,
          components: withoutTemplateLockComponents(
            enabledComponents(repository),
          ),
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
