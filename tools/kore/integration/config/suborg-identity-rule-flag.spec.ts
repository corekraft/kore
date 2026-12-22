import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  featureEnabled,
  flagEntry,
  loadRepository,
  requiredFlags,
  validateRepository,
} from "../../src/config/index.js";
import type { Repository } from "../../src/config/index.js";

const flag = "suborg-identity-rule";
const overlays = ["local", "vps", "managed-example"];

async function withFlags(
  name: string,
  set: Record<string, boolean>,
): Promise<Repository> {
  const base = await loadRepository(name);
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, ...set },
    },
  };
}

test("suborg-identity-rule is declared false in every overlay, so the identity rule stays dark", async () => {
  for (const name of overlays) {
    const repository = await loadRepository(name);
    assert.equal(repository.environment.features?.[flag], false, name);
    assert.equal(featureEnabled(repository.environment, flag), false, name);
  }
});

test("suborg-identity-rule is a feature flag in the manifest that applies to every overlay", async () => {
  const { flags } = await loadRepository("local");
  assert.equal(flagEntry(flags, flag)?.kind, "feature");
  for (const name of overlays) {
    assert.ok(
      appliedFlags(flags, name).includes(flag),
      `${name} lists the flag`,
    );
  }
});

test("suborg-identity-rule needs suborg-tenancy and suborg-network-policy, the policies it renders beside", async () => {
  const { flags } = await loadRepository("local");
  assert.deepEqual(requiredFlags(flags, flag), [
    "suborg-tenancy",
    "suborg-network-policy",
  ]);
});

test("turning suborg-identity-rule on without suborg-network-policy fails validation, naming the missing flag", async () => {
  const repository = await withFlags("local", {
    [flag]: true,
    "suborg-tenancy": true,
    "suborg-network-policy": false,
  });
  await assert.rejects(validateRepository(repository), (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    assert.match(
      message,
      /flag suborg-identity-rule is on in the local overlay but requires suborg-network-policy, which is off there/,
    );
    return true;
  });
});
