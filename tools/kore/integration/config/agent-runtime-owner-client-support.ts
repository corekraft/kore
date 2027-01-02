import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import {
  componentValues,
  featureHelmArgs,
  findRoot,
  loadRepository,
  platformHelmArgs,
} from "../../src/config/index.js";

const run = promisify(execFile);

export interface Resource {
  apiVersion: string;
  kind: string;
  metadata: { name: string; annotations?: Record<string, string> };
  spec: {
    managementPolicies?: string[];
    providerConfigRef?: { kind: string; name: string };
    forProvider: Record<string, unknown>;
  };
}

export async function render(
  set: string[] = [],
  environment = "local",
): Promise<string> {
  const root = await findRoot();
  const repository = await loadRepository(environment);
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-platform-keycloak",
  )!;
  const valuesArgs = componentValues(repository, component).flatMap((file) => [
    "--values",
    join(root, file),
  ]);
  const { stdout } = await run("helm", [
    "template",
    "kore-platform-keycloak",
    join(root, "infra/charts/platform-keycloak"),
    "--namespace",
    "keycloak",
    ...valuesArgs,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(repository.environment, "kore-platform-keycloak"),
    ...set,
  ]);
  return stdout;
}

export const enabled = ["--set", "features.agent-runtime-owner-client=true"];

export const disabled = ["--set", "agentRuntimeOwnerClient.disabled=true"];

export const ownedKinds = [
  "AudienceProtocolMapper",
  "Client",
  "ClientDefaultScopes",
  "ClientOptionalScopes",
];

export function withoutEnabled(resource: Resource): unknown {
  const forProvider = { ...resource.spec.forProvider };
  delete forProvider.enabled;
  return { ...resource, spec: { ...resource.spec, forProvider } };
}

export async function resources(set: string[] = enabled): Promise<Resource[]> {
  const documents = parseAllDocuments(await render(set)).map(
    (document) => document.toJS() as Resource | null,
  );
  return documents.filter(
    (document): document is Resource => document !== null,
  );
}

export async function ownerResources(set: string[] = enabled): Promise<Resource[]> {
  return (await resources(set)).filter((resource) =>
    resource.metadata.name.startsWith("kore-terminal"),
  );
}

export async function onlyOf(kind: string): Promise<Resource> {
  const matches = (await resources()).filter(
    (resource) =>
      resource.kind === kind && resource.metadata.name !== "kore-lanes-person",
  );
  assert.equal(matches.length, 1, `the enabled chart renders one ${kind}`);
  return matches[0] as Resource;
}

