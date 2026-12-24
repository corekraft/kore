import assert from "node:assert/strict";
import { test } from "vitest";

const noTokenRequest =
  "[Capability request: a gateway rule refuses a call with no token on the flag service route](https://github.com/corekraft/kore/issues/8801)";

test.skip(`${noTokenRequest}, once its request lands`, () => {
  assert.fail(
    "The rule that refuses a call with no token does not exist yet. Expect a rule that targets the HTTPRoute flag-service and refuses a request with no token, rendered with the backend of the route, and that a report-only rule does not satisfy it. Name its kind when the request lands, then remove this skip.",
  );
});
