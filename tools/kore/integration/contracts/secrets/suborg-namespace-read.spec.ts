import assert from "node:assert/strict";
import { expect, test } from "vitest";
import {
  brokenReadRules,
  checkSuborgReadContract,
  createNamespaceReadStub,
  valueOf,
} from "./suborg-namespace-read-support.js";

test("a namespace reads a key under its own suborg", async () => {
  const stub = createNamespaceReadStub();
  const response = await stub.read({
    namespace: "acme",
    path: "acme/billing/api-key",
  });
  expect(response).toEqual({ status: 200, value: valueOf("acme") });
});

test("a namespace refuses a key of another suborg, and the error names its own path", async () => {
  const stub = createNamespaceReadStub();
  const response = await stub.read({
    namespace: "acme",
    path: "globex/billing/api-key",
  });
  expect(response).toMatchObject({
    status: 403,
    error: expect.stringContaining("`acme/`"),
  });
  expect(response).not.toHaveProperty("value");
});

test("a preview namespace refuses a key of another suborg, in both directions, and its own suborg key until a decision admits it", async () => {
  const stub = createNamespaceReadStub();
  const acmePreviewReadsGlobex = await stub.read({
    namespace: "acme--preview",
    path: "globex/billing/api-key",
  });
  const globexPreviewReadsAcme = await stub.read({
    namespace: "globex--preview",
    path: "acme/billing/api-key",
  });
  const acmePreviewReadsAcme = await stub.read({
    namespace: "acme--preview",
    path: "acme/billing/api-key",
  });
  expect(acmePreviewReadsGlobex.status).toBe(403);
  expect(globexPreviewReadsAcme.status).toBe(403);
  expect(acmePreviewReadsAcme).toMatchObject({
    status: 403,
    error: expect.stringContaining(
      "reads no suborg key until a decision admits it",
    ),
  });
  expect(acmePreviewReadsAcme).toMatchObject({
    error: expect.stringContaining(
      "Run the read from the suborg's namespace `acme`",
    ),
  });
});

test("a namespace refuses a key of a suborg whose name only starts with its own", async () => {
  const stub = createNamespaceReadStub();
  const response = await stub.read({
    namespace: "acme",
    path: "acme-2/billing/api-key",
  });
  expect(response.status).toBe(403);
});

test("a namespace refuses a key path that climbs out of its suborg with a dot segment", async () => {
  const stub = createNamespaceReadStub();
  const response = await stub.read({
    namespace: "acme",
    path: "acme/../globex/billing/api-key",
  });
  expect(response.status).toBe(403);
  expect(JSON.stringify(response)).not.toContain(valueOf("globex"));
});

test("a refused read logs the namespace and the path, and never the value", async () => {
  const stub = createNamespaceReadStub();
  await stub.read({ namespace: "acme", path: "globex/billing/api-key" });
  expect(stub.lines).toHaveLength(1);
  expect(stub.lines[0]).toContain("acme");
  expect(stub.lines[0]).toContain("globex/billing/api-key");
  expect(stub.lines[0]).not.toContain(valueOf("globex"));
});

test("the reference store meets every rule of the suborg read contract", async () => {
  expect(await checkSuborgReadContract(createNamespaceReadStub())).toEqual([]);
});

test.each(brokenReadRules)(
  "the contract fails a store that $description",
  async ({ rule, breaks }) => {
    const violations = await checkSuborgReadContract(
      createNamespaceReadStub(rule),
    );
    expect(violations).toContain(breaks);
  },
);

const livePolicy =
  "the templated read policy of the kore-suborgs role in the OpenTofu vault config";

test.skip(`a namespace refuses a key of another suborg from OpenBao, once ${livePolicy} exists`, () => {
  assert.fail(
    "The templated read policy does not exist yet, so OpenBao cannot refuse a read. Expect a read from namespace acme of the key acme-2/billing/api-key to return 403 from OpenBao, then remove this skip.",
  );
});

test.skip(`a preview namespace refuses a key of another suborg from OpenBao, once ${livePolicy} exists`, () => {
  assert.fail(
    "The templated read policy does not exist yet, so OpenBao cannot refuse a read. Expect a read from namespace globex--preview of the key acme/billing/api-key to return 403 from OpenBao, then remove this skip.",
  );
});
