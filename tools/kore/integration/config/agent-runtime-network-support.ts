import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect } from "vitest";
import { parseAllDocuments } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { substrateRouterPodPort } from "./agent-substrate-upstream-render-support.js";

const run = promisify(execFile);

export interface EgressRule {
  to?: Record<string, unknown>[];
  ports?: { protocol: string; port: number }[];
}

export interface NetworkPolicy {
  kind: string;
  metadata: { name: string; namespace?: string };
  spec: {
    podSelector: unknown;
    policyTypes: string[];
    ingress?: unknown[];
    egress?: EgressRule[];
  };
}

export const mesh = 15008;

export const https = [{ protocol: "TCP", port: 443 }];

export function inCluster(
  namespace: string,
  labels: Record<string, string>,
  ...ports: number[]
): EgressRule {
  return {
    to: [
      {
        namespaceSelector: {
          matchLabels: { "kubernetes.io/metadata.name": namespace },
        },
        podSelector: { matchLabels: labels },
      },
    ],
    ports: ports.map((port) => ({ protocol: "TCP", port })),
  };
}

const dnsRule: EgressRule = {
  ...inCluster("kube-system", { "k8s-app": "kube-dns" }),
  ports: [
    { protocol: "UDP", port: 53 },
    { protocol: "TCP", port: 53 },
  ],
};

export const serviceRules: EgressRule[] = [
  dnsRule,
  inCluster("keycloak", { app: "keycloak" }, 8080, mesh),
  inCluster(
    "observability",
    { "app.kubernetes.io/name": "opentelemetry-collector" },
    4317,
    4318,
    mesh,
  ),
  inCluster("ate-system", { app: "ate-api-server" }, 443, mesh),
  inCluster(
    "ate-system",
    { app: "atenet-router" },
    await substrateRouterPodPort(),
    mesh,
  ),
];

async function policies(...args: string[]): Promise<NetworkPolicy[]> {
  const { stdout } = await run("helm", [
    "template",
    "agent-runtime",
    join(await findRoot(), "apps/agent-runtime/charts/workload"),
    ...args,
  ]);
  return parseAllDocuments(stdout)
    .map((document) => document.toJS() as NetworkPolicy | null)
    .filter(
      (manifest): manifest is NetworkPolicy =>
        manifest?.kind === "NetworkPolicy",
    );
}

export async function policy(...args: string[]): Promise<NetworkPolicy> {
  const found = await policies(...args);
  expect(found, "the chart renders exactly one NetworkPolicy").toHaveLength(1);
  return found[0]!;
}

export function allow(...entries: unknown[]): string[] {
  return ["--set-json", `egressAllow=${JSON.stringify(entries)}`];
}
