import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../../src/config/index.js";

const flag = "suborg-image-policy";

const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

const request =
  "[Capability request: decide whether an app may add an image rule of its own, and under which flag](https://github.com/corekraft/kore/issues/6758)";

test(`the flag suborg-image-policy is in infra/catalog/flags.yaml and is off in every overlay, where an absent key counts as off`, async () => {
  const { flags } = await loadRepository("local");
  assert.ok(
    flagEntry(flags, flag),
    `${flag} has no entry in infra/catalog/flags.yaml`,
  );
  for (const name of overlays) {
    const { environment } = await loadRepository(name);
    assert.notEqual(
      environment.features?.[flag],
      true,
      `the ${name} overlay turns ${flag} on: set it to false`,
    );
  }
});

test.skip(`an app may add an image rule of its own only under a recorded decision that says yes, that names the flag guarding a yes and that names who may sign for an app image rule, once ${request} lands`, () => {
  assert.fail(
    "No recorded decision says whether an app may add an image rule of its own. Images records one decision. It says yes or no, names the flag that guards a yes, and names who may sign. Then remove this skip.",
  );
});
