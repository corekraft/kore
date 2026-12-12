import assert from "node:assert/strict";
import { test } from "vitest";
import { flagEntry, loadRepository } from "../../src/config/index.js";

test("golden-path-session-claim-prune-guard is declared off in every overlay and requires golden-path-bff-shared-session, so the flag-off render is main's", async () => {
  for (const name of ["local", "vps", "managed-example"]) {
    const { environment, flags } = await loadRepository(name);
    assert.equal(
      environment.features?.["golden-path-session-claim-prune-guard"],
      false,
      name,
    );
    assert.deepEqual(
      flagEntry(flags, "golden-path-session-claim-prune-guard")?.requires,
      ["golden-path-bff-shared-session"],
    );
  }
});
