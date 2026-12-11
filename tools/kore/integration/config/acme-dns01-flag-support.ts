import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  componentValues,
  featureHelmArgs,
  loadRepository,
  platformHelmArgs,
  type Repository,
} from "../../src/config/index.js";

export const run = promisify(execFile);
export const flag = "acme-dns01";
export const chartPath = "infra/charts/platform-certificate";
export const exampleDomain = "example.com";
export const runTime = { KORE_PLATFORM_DOMAIN: exampleDomain };

export function withoutInClusterCa(base: Repository): Record<string, boolean> {
  const features = { ...base.environment.features };
  if (features["in-cluster-ca"] === true) {
    features["in-cluster-ca"] = false;
  }
  return features;
}

export async function withAcme(name: string, on: boolean): Promise<Repository> {
  const base = await loadRepository(name);
  return {
    ...base,
    environment: {
      ...base.environment,
      features: { ...withoutInClusterCa(base), [flag]: on },
    },
  };
}

export async function renderCertificate(
  repository: Repository,
  suborgs: readonly string[] = [],
  withComponentValues = false,
): Promise<string> {
  const component = repository.catalog.components.find(
    (c) => c.name === "kore-local-tls",
  )!;
  const valuesArgs = withComponentValues
    ? componentValues(repository, component).flatMap((file) => [
        "--values",
        join(repository.root, file),
      ])
    : [];
  const { stdout } = await run("helm", [
    "template",
    component.name,
    join(repository.root, chartPath),
    "--namespace",
    component.namespace,
    ...valuesArgs,
    ...featureHelmArgs(repository.environment),
    ...platformHelmArgs(
      repository.environment,
      component.name,
      runTime,
      suborgs,
    ),
  ]);
  return stdout;
}

export function clusterIssuers(rendered: string): string[] {
  return rendered
    .split(/^---$/m)
    .filter((document) => /^kind: ClusterIssuer$/m.test(document));
}

export function certificates(rendered: string): string[] {
  return rendered
    .split(/^---$/m)
    .filter((document) => /^kind: Certificate$/m.test(document));
}

export function dnsNames(document: string): string[] {
  return [...document.matchAll(/^\s+- "([^"]+)"$/gm)].map((m) => m[1]!);
}

export function wildcards(rendered: string): string[] {
  return certificates(rendered).filter((document) =>
    dnsNames(document).some((name) => name.startsWith("*.")),
  );
}

