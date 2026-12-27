import assert from "node:assert/strict";
import test from "node:test";
import { live } from "./identity-live.js";
import { checkSignIn, localSetup } from "../testing/index.js";

test(
  "a sign-in through Keycloak reaches Backstage, and a request with no sign-in is refused",
  live,
  async () => {
    const { repository, runner } = await localSetup();
    const result = await checkSignIn(repository, runner);
    console.log(JSON.stringify(result));
    assert.deepEqual(
      result.assertions.map((assertion) => assertion.name),
      ["signed-in call succeeds", "request with no sign-in is refused"],
    );
    for (const assertion of result.assertions) {
      assert.equal(assertion.ok, true, assertion.name);
    }
  },
);
