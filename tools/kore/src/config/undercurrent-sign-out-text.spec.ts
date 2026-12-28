import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";

const REALM =
  "infra/charts/platform-apis/templates/organization-composition.yaml";
const SCREEN_TEXT =
  "apps/undercurrent/bff/src/main/kotlin/dev/kore/bff/signin/SignOutController.kt";
const LONGEST_SIGN_IN = /\bssoSessionMaxLifespan: (\d+)h\b/;
const SAID_ON_SCREEN = /It ends by itself within (\d+) hours\./;

function read(path: string): string {
  return readFileSync(new URL(`../../../../${path}`, import.meta.url), "utf8");
}

test("the sign-out text names the longest sign-in that the platform realm allows", () => {
  const [, allowed] = LONGEST_SIGN_IN.exec(read(REALM)) ?? [];
  assert.ok(
    allowed,
    `${REALM} sets no ssoSessionMaxLifespan in whole hours. Set it in hours there, or correct this check.`,
  );
  const [, said] = SAID_ON_SCREEN.exec(read(SCREEN_TEXT)) ?? [];
  assert.equal(
    said,
    allowed,
    `${REALM} lets a sign-in last ${allowed} hours. Write "It ends by itself within ${allowed} hours." in ${SCREEN_TEXT}.`,
  );
});
