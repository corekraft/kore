import assert from "node:assert/strict";
import { test } from "vitest";
import { storageNamespaceManifest } from "./storage-namespace-support.js";

const SHARED_GATEWAY_LABEL = "platform.kore.dev/shared-gateway";

test("the storage namespace carries the shared Gateway label with the value true while platform-shared-gateway is on", () => {
  const manifest = storageNamespaceManifest({
    name: "kore-storage-it",
    sharedGateway: true,
  });
  assert.equal(manifest.metadata.labels[SHARED_GATEWAY_LABEL], "true");
});

test("the storage namespace carries no shared Gateway label while platform-shared-gateway is off", () => {
  const manifest = storageNamespaceManifest({
    name: "kore-storage-it",
    sharedGateway: false,
  });
  assert.equal(manifest.metadata.labels[SHARED_GATEWAY_LABEL], undefined);
});

test("the storage manifest is a Namespace with the name it is given, whichever way the flag is set", () => {
  for (const sharedGateway of [true, false]) {
    const manifest = storageNamespaceManifest({
      name: "kore-storage-it",
      sharedGateway,
    });
    assert.equal(manifest.apiVersion, "v1");
    assert.equal(manifest.kind, "Namespace");
    assert.equal(manifest.metadata.name, "kore-storage-it");
  }
});
