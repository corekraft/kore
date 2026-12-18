import assert from "node:assert/strict";
import { test } from "vitest";

const request =
  "[Capability request: give Admission policy a read-only list of the namespaces that one app owns](https://github.com/corekraft/kore/issues/6756)";

test.skip(`the read-only namespace list of one app names that app's namespaces by its service name, once ${request} lands`, () => {
  assert.fail(
    "The read-only namespace list does not exist yet. Expect the answer for service billing to name its namespaces, such as billing-dev and billing-prod, by service name, then remove this skip.",
  );
});

test.skip(`the read-only namespace list of one app holds no namespace of another app, also when two apps share a suborg, once ${request} lands`, () => {
  assert.fail(
    "The read-only namespace list does not exist yet. Expect the answer for service billing to hold no namespace of service ledger when both services share one suborg, then remove this skip.",
  );
});
