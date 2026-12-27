import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseAllDocuments } from "yaml";
import {
  componentValues,
  featureHelmArgs,
  loadRepository,
  platformHelmArgs,
  type Repository,
} from "../../src/config/index.js";

export const run = promisify(execFile);

export const flag = "agent-runtime-operator-client";
export const chartPath = "infra/charts/platform-keycloak";
export const objectPrefix = "agent-runtime-operator";

export const localId =
  "spiffe://cluster.local/ns/agents--local/sa/agent-runtime-operator";
export const nonprodId =
  "spiffe://cluster.local/ns/agents--nonprod/sa/agent-runtime-operator";

export const ownedKinds = [
  "AudienceProtocolMapper",
  "Client",
  "ClientDefaultScopes",
  "ClientOptionalScopes",
  "HardcodedClaimProtocolMapper",
];

export interface Resource {
  kind: string;
  metadata: {
    name: string;
    namespace?: string;
    annotations?: Record<string, string>;
  };
  spec: {
    managementPolicies?: string[];
    writeConnectionSecretToRef?: { name: string };
    forProvider: Record<string, unknown>;
  };
}

export interface Options {
  flagOn?: boolean;
  disabled?: boolean;
  clientId?: string;
}

async function repositoryWith(
  name: string,
  flagOn: boolean | undefined,
): Promise<Repository> {
  const base = await loadRepository(name);
  if (flagOn === undefined) {
    return base;
  }
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...base.environment.features, [flag]: flagOn },
    },
  };
}

export async function render(
  name: string,
  options: Options = {},
): Promise<string> {
  const repository = await repositoryWith(name, options.flagOn);
  const component = repository.catalog.components.find(
    (candidate) => candidate.name === "kore-platform-keycloak",
  )!;
  const valuesArgs = componentValues(repository, component).flatMap((file) => [
    "--values",
    join(repository.root, file),
  ]);
  const sets = [
    ...(options.disabled === undefined
      ? []
      : ["--set", `agentRuntimeOperatorClient.disabled=${options.disabled}`]),
    ...(options.clientId === undefined
      ? []
      : [
          "--set-string",
          `agentRuntimeOperatorClient.clientId=${options.clientId}`,
        ]),
  ];
  const { stdout } = await run("helm", [
    "template",
    component.name,
    join(repository.root, chartPath),
    "--namespace",
    component.namespace,
    ...valuesArgs,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(repository.environment, component.name),
    ...sets,
  ]);
  return stdout;
}

export async function resources(
  name: string,
  options: Options = {},
): Promise<Resource[]> {
  return parseAllDocuments(await render(name, options))
    .map((document) => document.toJS() as Resource | null)
    .filter(
      (document): document is Resource =>
        document !== null && document.metadata?.name?.startsWith(objectPrefix),
    );
}

export function withoutEnabled(resource: Resource): unknown {
  const forProvider = { ...resource.spec.forProvider };
  delete forProvider.enabled;
  return { ...resource, spec: { ...resource.spec, forProvider } };
}
