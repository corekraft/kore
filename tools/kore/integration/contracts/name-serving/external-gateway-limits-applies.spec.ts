import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../../src/config/index.js";

const flag = "external-gateway-limits";

test.skip("the flag external-gateway-limits applies to nonprod and prod in infra/catalog/flags.yaml, once [Capability request: the flag manifest applies external-gateway-limits to nonprod and prod](https://github.com/corekraft/kore/issues/6717) lands", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.ok(entry, `${flag} has no entry in infra/catalog/flags.yaml`);
  for (const environment of ["nonprod", "prod"]) {
    assert.ok(
      entry.applies.includes(environment),
      `${flag} applies to ${entry.applies.join(", ")}; add ${environment} to its applies in infra/catalog/flags.yaml`,
    );
  }
});
