import assert from "node:assert/strict";
import { join } from "node:path";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { ProcessRunner } from "../../src/runtime/index.js";

export const chartPath = "apps/credential-provider/charts/workload";
export const name = "credential-provider";
export const digest = `sha256:${"a".repeat(64)}`;
export const madeUpValues: Record<string, string> = {
  "credentialProvider.atespace": "ate-local-proof",
  "credentialProvider.grantsUrl": "https://credential-grants.kore-credential-provider.svc:8080",
  "credentialProvider.openBaoAddress": "https://openbao.kore-credential-provider.svc:8200",
  "image.digest": digest,
};

interface Metadata {
  name: string;
  namespace?: string;
  labels?: Record<string, string>;
}

interface EnvVar {
  name: string;
  value: string;
}

interface Container {
  image: string;
  ports: { name: string; containerPort: number }[];
  env: EnvVar[];
  readinessProbe?: unknown;
  securityContext: Record<string, unknown>;
}

interface Volume {
  name: string;
  projected?: { sources: unknown[] };
  configMap?: unknown;
}

interface PodSpec {
  automountServiceAccountToken: boolean;
  securityContext: Record<string, unknown>;
  containers: Container[];
  volumes: Volume[];
}

interface Deployment {
  kind: "Deployment";
  metadata: Metadata;
  spec: {
    replicas: number;
    template: { metadata: { labels: Record<string, string> }; spec: PodSpec };
  };
}

interface Service {
  kind: "Service";
  metadata: Metadata;
  spec: {
    selector: Record<string, string>;
    ports: { name: string; port: number; targetPort: string; protocol: string }[];
  };
}

interface ServiceAccount {
  kind: "ServiceAccount";
  metadata: Metadata;
  automountServiceAccountToken?: boolean;
}

type Resource = Deployment | Service | ServiceAccount;

export async function render(
  flagOn: boolean,
  values: Record<string, string | Record<string, unknown> | null> = madeUpValues,
): Promise<Resource[]> {
  const args = [
    "template",
    name,
    join(await findRoot(), chartPath),
    "--namespace",
    "kore-credential-provider",
  ];
  if (flagOn) {
    args.push("--set", `features.${name}=true`);
  }
  for (const [key, value] of Object.entries(values)) {
    if (typeof value === "string") {
      args.push("--set-string", `${key}=${value}`);
    } else {
      args.push("--set-json", `${key}=${JSON.stringify(value)}`);
    }
  }
  const { stdout } = await new ProcessRunner().run("helm", args, { capture: true });
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as Resource | null)
    .filter((document): document is Resource => document !== null);
}

export function oneOf<Kind extends Resource["kind"]>(
  documents: Resource[],
  kind: Kind,
): Extract<Resource, { kind: Kind }> {
  const found = documents.filter(
    (document): document is Extract<Resource, { kind: Kind }> => document.kind === kind,
  );
  assert.equal(found.length, 1, `the chart renders one ${kind}`);
  return found[0]!;
}

export function envOf(deployment: Deployment): Record<string, string> {
  const container = deployment.spec.template.spec.containers[0]!;
  return Object.fromEntries(container.env.map((variable) => [variable.name, variable.value]));
}

export function volumeNamed(deployment: Deployment, volume: string): Volume {
  const found = deployment.spec.template.spec.volumes.find(
    (candidate) => candidate.name === volume,
  );
  assert.ok(found, `the Deployment has the volume ${volume}`);
  return found;
}

