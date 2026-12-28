import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "vitest";

const TEST_SUPPORT =
  "apps/undercurrent/bff/src/test/kotlin/dev/kore/bff/KeycloakForTests.kt";
const PLATFORM_VALUES = [
  "infra/environments/common/values/keycloak-operator.yaml",
  "infra/environments/nonprod/values/mirror/keycloak-operator.yaml",
  "infra/environments/prod/values/mirror/keycloak-operator.yaml",
  "infra/environments/vps/values/mirror/keycloak-operator.yaml",
  "infra/environments/managed-example/values/mirror/keycloak-operator.yaml",
];
const KEYCLOAK_IMAGE = /\/keycloak(?:-server)?:([\w.-]+@sha256:[0-9a-f]{64})"/g;

function versionsIn(path: string): string[] {
  const file = new URL(`../../../../${path}`, import.meta.url);
  assert.ok(
    existsSync(file),
    `${path} does not exist. Restore the file, or correct the path where this check names it.`,
  );
  const text = readFileSync(file, "utf8");
  const versions = [...text.matchAll(KEYCLOAK_IMAGE)].flatMap(
    (match) => match[1] ?? [],
  );
  assert.notDeepEqual(
    versions,
    [],
    `${path} names no Keycloak image with a tag and a digest. Name the image there, or correct the path in this check.`,
  );
  return versions;
}

test("the sign-in specs run the Keycloak version that each environment runs", () => {
  const [tested] = versionsIn(TEST_SUPPORT);
  for (const path of PLATFORM_VALUES) {
    for (const runs of versionsIn(path)) {
      assert.equal(
        tested,
        runs,
        `${path} runs Keycloak ${runs}, and the sign-in specs run ${tested}. Set IMAGE in ${TEST_SUPPORT} to the version of the platform, so that the specs run on it first.`,
      );
    }
  }
});
