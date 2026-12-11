import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);

export const lockEntries = JSON.stringify({
  "static-frontend": {
    image: "ghcr.io/corekraft/kore/static-frontend-template",
    digest: `sha256:${"a".repeat(64)}`,
    signer: "s",
  },
  "kotlin-bff": {
    image: "ghcr.io/corekraft/kore/kotlin-bff-template",
    digest: `sha256:${"b".repeat(64)}`,
    signer: "s",
  },
});
export const listenerArgs = [
  "--set",
  "suborgTenancy=true",
  "--set",
  "serviceRecords=true",
  "--set",
  "serviceListenerSets=true",
  "--set-string",
  "ingress.internalDomain=internal.kore.internal",
  "--set-string",
  "ingress.internalGateway.name=kore-gateway",
  "--set-string",
  "ingress.internalGateway.namespace=kore-system",
];
export const externalArgs = [
  "--set-string",
  "ingress.externalGateway.name=kore-external",
  "--set-string",
  "ingress.externalGateway.namespace=kore-external-system",
];
export const entry = {
  name: "auth-db",
  version: 17,
  size: "1Gi",
  retentionPolicy: "Retain",
};

export async function delivery(...extra: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-delivery",
    join(root, "infra/charts/golden-path-delivery"),
    "--set-string",
    "repoURL=https://github.com/corekraft/kore.git",
    "--set-string",
    `revision=${"c".repeat(40)}`,
    "--set-string",
    "environment=local",
    "--set-json",
    `templateImages=${lockEntries}`,
    "--set-string",
    "ingress.platformDomain=kore.internal",
    "--set-string",
    "ingress.gatewayClassName=agentgateway",
    ...extra,
  ]);
  return stdout;
}

export const equalDomainsArgs = [
  ...listenerArgs,
  "--set-string",
  "ingress.internalDomain=kore.internal",
];

export const issuerArgs = [
  "--set-string",
  "ingress.externalGateway.issuer=letsencrypt-staging",
];

export const claimingArgs = [
  ...listenerArgs,
  ...externalArgs,
  ...issuerArgs,
  "--set-json",
  `claimedNames=${JSON.stringify({ shop: ["shop.example.com"] })}`,
];
