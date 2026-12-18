import assert from "node:assert/strict";
import { test } from "vitest";

type NamespaceRecord = {
  readonly namespace: string;
  readonly service: string;
  readonly suborg: string;
};

type NamespaceAnswer = {
  readonly service: string;
  readonly namespaces: readonly string[];
};

const request =
  "[Capability request: give Admission policy a read-only list of the namespaces that one app owns](https://github.com/corekraft/kore/issues/6756)";

const records: readonly NamespaceRecord[] = Object.freeze([
  Object.freeze({
    namespace: "billing-dev",
    service: "billing",
    suborg: "acme",
  }),
  Object.freeze({
    namespace: "billing-prod",
    service: "billing",
    suborg: "acme",
  }),
  Object.freeze({
    namespace: "ledger-prod",
    service: "ledger",
    suborg: "acme",
  }),
]);

function listAppNamespaces(service: string): NamespaceAnswer {
  return Object.freeze({
    service,
    namespaces: Object.freeze(
      records
        .filter((record) => record.service === service)
        .map((record) => record.namespace),
    ),
  });
}

test.skip(`the read-only namespace list names the namespaces of one app by its service name, once ${request} lands`, () => {
  assert.deepEqual(listAppNamespaces("billing").namespaces, [
    "billing-dev",
    "billing-prod",
  ]);
  assert.deepEqual(listAppNamespaces("ledger").namespaces, ["ledger-prod"]);
});

test.skip(`the read-only namespace list holds no namespace of another app, also when two apps share a suborg, once ${request} lands`, () => {
  const sharedSuborg = new Set(records.map((record) => record.suborg));
  assert.equal(
    sharedSuborg.size,
    1,
    "the fixture puts both apps in one suborg",
  );
  const answer = listAppNamespaces("billing");
  const otherApps = records.filter((record) => record.service !== "billing");
  for (const record of otherApps) {
    assert.ok(
      !answer.namespaces.includes(record.namespace),
      `the namespace list of billing holds ${record.namespace}, which belongs to ${record.service}`,
    );
  }
});
