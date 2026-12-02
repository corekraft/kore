import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { gatewayClassName, type Repository } from "../../src/config/index.js";
import { helmEnv, helmTemplateArgs } from "../../src/platform/index.js";
import { withAbsoluteChart } from "../../src/testing/index.js";

export const dataPathQosFlag = "data-path-guaranteed-qos";

export function withQos(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [dataPathQosFlag]: on },
    },
  };
}

export interface Sizes {
  cpu?: string;
  memory?: string;
}

export interface Resources {
  requests?: Sizes | null;
  limits?: Sizes | null;
}

export interface Container {
  name: string;
  resources?: Resources | null;
}

export interface PodSpec {
  containers?: Container[];
  initContainers?: Container[];
  priorityClassName?: string;
}

export interface Doc {
  kind?: string;
  metadata?: { name?: string };
  spec?: {
    template?: { spec?: PodSpec };
    resources?: Resources | null;
    deployment?: { spec?: { template?: { spec?: PodSpec } } };
  };
  data?: { deployment?: string };
  value?: number;
  globalDefault?: boolean;
}

export interface ContainerSizes {
  name: string;
  requests?: Sizes;
  limits?: Sizes;
}

export function documents(text: string): Doc[] {
  const json = execFileSync("yq", ["-o=json", "-I=0", "."], {
    input: text,
    encoding: "utf8",
  });
  return json
    .split("\n")
    .filter((line) => line.trim() !== "" && line !== "null")
    .map((line): Doc => JSON.parse(line));
}

export function find(docs: Doc[], kind: string, name: string): Doc {
  const found = docs.find(
    (doc) => doc.kind === kind && doc.metadata?.name === name,
  );
  assert.ok(found, `the render holds ${kind}/${name}`);
  return found;
}

export function containersOf(podSpec: PodSpec): ContainerSizes[] {
  return [...(podSpec.initContainers ?? []), ...(podSpec.containers ?? [])].map(
    (container) => ({
      name: container.name,
      ...(container.resources?.requests
        ? { requests: container.resources.requests }
        : {}),
      ...(container.resources?.limits
        ? { limits: container.resources.limits }
        : {}),
    }),
  );
}

const SIZED = ["cpu", "memory"] as const;

function isGuaranteed({ requests = {}, limits = {} }: ContainerSizes): boolean {
  return SIZED.every(
    (resource) =>
      requests[resource] !== undefined &&
      requests[resource] === limits[resource],
  );
}

export function guaranteed(containers: ContainerSizes[]): boolean {
  return containers.length > 0 && containers.every(isGuaranteed);
}

export function podSpecOf(docs: Doc[], kind: string, name: string): PodSpec {
  const spec = find(docs, kind, name).spec?.template?.spec;
  assert.ok(spec, `${kind}/${name} has a pod template`);
  return spec;
}

export function containerNamed(
  containers: ContainerSizes[],
  name: string,
): ContainerSizes {
  const found = containers.find((c) => c.name === name);
  assert.ok(found, `the pod holds the ${name} container`);
  return found;
}

export function gatewayOverlaySizes(
  repository: Repository,
  output: string,
): ContainerSizes | undefined {
  const docs = documents(output);
  if (gatewayClassName(repository.environment) === "istio") {
    const configMap = docs.find(
      (doc) =>
        doc.kind === "ConfigMap" &&
        doc.metadata?.name === "kore-gateway-service",
    );
    const patch = configMap?.data?.deployment;
    if (patch === undefined) {
      return undefined;
    }
    const patched = documents(patch)[0];
    return containersOf(patched?.spec?.template?.spec ?? {}).find(
      (c) => c.name === "istio-proxy",
    );
  }
  const parameters = docs.find(
    (doc) =>
      doc.kind === "AgentgatewayParameters" &&
      doc.metadata?.name === "kore-gateway-service",
  );
  const resources = parameters?.spec?.resources;
  if (!resources) {
    return undefined;
  }
  return {
    name: "proxy",
    ...(resources.requests ? { requests: resources.requests } : {}),
    ...(resources.limits ? { limits: resources.limits } : {}),
  };
}

export function renderComponent(repository: Repository, name: string): string {
  const component = repository.catalog.components.find((c) => c.name === name);
  assert.ok(component, `the catalog has the ${name} component`);
  return execFileSync(
    "helm",
    withAbsoluteChart(
      repository,
      component,
      helmTemplateArgs(repository, component),
    ),
    {
      cwd: repository.root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      env: helmEnv(repository, component) ?? process.env,
    },
  );
}

export const overlays = ["local", "vps", "managed-example"];
