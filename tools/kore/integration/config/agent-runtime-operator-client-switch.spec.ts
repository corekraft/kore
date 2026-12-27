import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";
import {
  chartPath,
  nonprodId,
  objectPrefix,
  ownedKinds,
  render,
  resources,
  run,
  withoutEnabled,
  type Resource,
} from "./agent-runtime-operator-client-support.js";

const disabled = { disabled: true, clientId: nonprodId };
const enabledNonprod = { flagOn: true };

test("with the flag off and disabled true, the five objects still render and the Client is disabled", async () => {
  const owned = await resources("nonprod", { flagOn: false, ...disabled });
  assert.deepEqual(owned.map((resource) => resource.kind).sort(), ownedKinds);
  const client = owned.find((resource) => resource.kind === "Client");
  assert.equal(client?.spec.forProvider.enabled, false);
});

test("with the flag on and disabled true, the Client is disabled too", async () => {
  const owned = await resources("nonprod", { flagOn: true, ...disabled });
  const client = owned.find((resource) => resource.kind === "Client");
  assert.equal(client?.spec.forProvider.enabled, false);
});

test("disabled changes only the Client's enabled, so the names, Orphan and Prune=false of the five objects match the enabled render", async () => {
  const enabledOwned = (
    await resources("nonprod", { flagOn: true, clientId: nonprodId })
  ).map(withoutEnabled);
  assert.deepEqual(
    (await resources("nonprod", { flagOn: true, ...disabled })).map(
      withoutEnabled,
    ),
    enabledOwned,
  );
  assert.deepEqual(
    (await resources("nonprod", { flagOn: false, ...disabled })).map(
      withoutEnabled,
    ),
    enabledOwned,
  );
});

test("each object keeps the orphan rule and is never pruned by a sync, so a removal from git does not end the client", async () => {
  const rendered = await render("nonprod", enabledNonprod);
  const documents = parseAllDocuments(rendered)
    .map((document) => document.toJS() as Resource | null)
    .filter(
      (resource): resource is Resource =>
        resource !== null && resource.metadata?.name?.startsWith(objectPrefix),
    );
  assert.equal(documents.length, ownedKinds.length);
  for (const resource of documents) {
    assert.deepEqual(
      resource.spec.managementPolicies,
      ["Observe", "Create", "Update", "LateInitialize"],
      `${resource.kind} keeps the orphan rule`,
    );
    assert.equal(
      resource.metadata.annotations?.["argocd.argoproj.io/sync-options"],
      "Prune=false",
      `${resource.kind} must never be pruned by a sync`,
    );
  }
});

test("a flag on with no clientId fails the render and names the value to set", async () => {
  await assert.rejects(
    render("nonprod", { flagOn: true, clientId: "" }),
    /The agent-runtime-operator client has no SPIFFE client id. Set agentRuntimeOperatorClient\.clientId/,
  );
});

test("the schema refuses a disabled value that is a string, and a misspelled key such as disable, so the render fails", async () => {
  const chart = join(await findRoot(), chartPath);
  await assert.rejects(
    run("helm", [
      "template",
      "kore-platform-keycloak",
      chart,
      "--namespace",
      "keycloak",
      "--set-string",
      "agentRuntimeOperatorClient.disabled=false",
    ]),
    /at '\/agentRuntimeOperatorClient\/disabled'/,
  );
  await assert.rejects(
    run("helm", [
      "template",
      "kore-platform-keycloak",
      chart,
      "--namespace",
      "keycloak",
      "--set",
      "agentRuntimeOperatorClient.disable=true",
    ]),
    /additional properties 'disable' not allowed/,
  );
});
