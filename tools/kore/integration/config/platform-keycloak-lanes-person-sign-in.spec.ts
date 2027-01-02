import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parseAllDocuments } from "yaml";
import {
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);
const ownerUserId = "3f9c1d2e-5b7a-4c8d-9e0f-1a2b3c4d5e6f";
const gateFlagOn = [
  "--set",
  "features.lanes-token-scopes=true",
  "--set",
  "features.lanes-person-sign-in=true",
  "--set-string",
  `lanesPersonClient.ownerUserId=${ownerUserId}`,
];

async function render(set: string[] = []): Promise<string> {
  const root = await findRoot();
  const repository = await loadRepository("local");
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-keycloak",
    join(root, "infra/charts/platform-keycloak"),
    "--namespace",
    "keycloak",
    ...platformHelmArgs(repository.environment, "kore-platform-keycloak"),
    ...set,
  ]);
  return stdout;
}

interface RenderedObject {
  kind: string;
  metadata: { name: string; annotations?: Record<string, string> };
  spec: { managementPolicies?: string[]; forProvider: Record<string, unknown> };
}

const documents = (rendered: string): RenderedObject[] =>
  parseAllDocuments(rendered)
    .map((document) => document.toJS() as RenderedObject | null)
    .filter((object): object is RenderedObject => object !== null);

const objectsOf = (rendered: string, kind: string): RenderedObject[] =>
  documents(rendered).filter((object) => object.kind === kind);

const gateObjects = (rendered: string): RenderedObject[] =>
  documents(rendered).filter((object) =>
    object.metadata.name.startsWith("lanes-owner"),
  );

const refName = (value: unknown): unknown => (value as { name: unknown }).name;

test("with the flag off the render holds no owner role, role mapping or owner assignment", async () => {
  assert.deepEqual(gateObjects(await render()), []);
});

test("with the flag on and the owner user id empty the render fails and names the value to set", async () => {
  await assert.rejects(
    render([
      "--set",
      "features.lanes-token-scopes=true",
      "--set",
      "features.lanes-person-sign-in=true",
    ]),
    /Set lanesPersonClient\.ownerUserId to the Keycloak user id/,
  );
});

test("with the flag on the render refuses an owner user id that is not a Keycloak user id, and names the value", async () => {
  await assert.rejects(
    render([
      "--set",
      "features.lanes-token-scopes=true",
      "--set",
      "features.lanes-person-sign-in=true",
      "--set-string",
      "lanesPersonClient.ownerUserId=owner",
    ]),
    /the owner user id "owner", which is not a Keycloak user id/,
  );
});

test("with the flag on and lanes-token-scopes off the render fails and names that flag", async () => {
  await assert.rejects(
    render([
      "--set",
      "features.lanes-person-sign-in=true",
      "--set-string",
      `lanesPersonClient.ownerUserId=${ownerUserId}`,
    ]),
    /Turn on lanes-token-scopes with lanes-person-sign-in/,
  );
});

test("with the flag on the gate renders the realm role lanes-owner and no Keycloak client", async () => {
  const rendered = await render(gateFlagOn);
  const [role] = objectsOf(rendered, "Role");
  assert.deepEqual(
    [role!.spec.forProvider.name, role!.spec.forProvider.realmId],
    ["lanes-owner", "platform"],
  );
  assert.deepEqual(objectsOf(rendered, "Client"), []);
});

test("the render maps the role lanes-owner to the scope open-lane", async () => {
  const [mapper] = objectsOf(await render(gateFlagOn), "RoleMapper");
  assert.equal(
    refName(mapper!.spec.forProvider.clientScopeIdRef),
    "lanes-scope-open-lane",
  );
  assert.equal(refName(mapper!.spec.forProvider.roleIdRef), "lanes-owner");
});

test("the render assigns the role lanes-owner to the owner user id only, and keeps the owner's other roles", async () => {
  const assignments = objectsOf(await render(gateFlagOn), "Roles").map(
    (object) => ({
      userId: object.spec.forProvider.userId,
      exhaustive: object.spec.forProvider.exhaustive,
      roleIdsRefs: object.spec.forProvider.roleIdsRefs,
    }),
  );
  assert.deepEqual(assignments, [
    {
      userId: ownerUserId,
      exhaustive: false,
      roleIdsRefs: [{ name: "lanes-owner" }],
    },
  ]);
});

test("every gate object keeps the orphan rule, so a sync never prunes it", async () => {
  for (const object of gateObjects(await render(gateFlagOn))) {
    assert.deepEqual(object.spec.managementPolicies, [
      "Observe",
      "Create",
      "Update",
      "LateInitialize",
    ]);
    assert.equal(
      object.metadata.annotations?.["argocd.argoproj.io/sync-options"],
      "Prune=false",
    );
  }
});

test("the chart default ships the owner user id empty", async () => {
  const root = await findRoot();
  const values = readFileSync(
    join(root, "infra/charts/platform-keycloak/values.yaml"),
    "utf8",
  );
  assert.match(values, /lanesPersonClient:\n\s+ownerUserId: ""/);
});
