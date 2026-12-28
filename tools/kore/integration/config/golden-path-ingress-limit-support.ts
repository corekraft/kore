import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const frontendImage = `ghcr.io/corekraft/kore/static-frontend-template@sha256:${"a".repeat(64)}`;
const bff = `ghcr.io/corekraft/kore/kotlin-bff-template@sha256:${"b".repeat(64)}`;

export const probeAddress = "169.254.7.127/32";

export async function renderArgs(...set: string[]): Promise<string> {
  const root = await findRoot();
  const { stdout } = await run("helm", [
    "template",
    "golden-path-workload",
    join(root, "infra/charts/golden-path-workload"),
    ...set,
  ]);
  return stdout;
}

export const workload = [
  "--set",
  "service=auth",
  "--set",
  `frontend.image=${frontendImage}`,
  "--set",
  `bff.image=${bff}`,
  "--set",
  "ingress.host=auth.acme.kore.internal",
  "--set",
  "ingress.gatewayClassName=agentgateway",
  "--set",
  "ingress.issuer=kore-local-ca",
];
export const sharedGateway = [
  "--set",
  "ingress.sharedGateway.name=kore-gateway",
  "--set",
  "ingress.sharedGateway.namespace=kore-system",
  "--set",
  "ingress.sharedGateway.domain=acme.kore.internal",
];
export const sharedExternalParent = [
  "--set",
  "ingress.sharedGateway.externalParent.name=kore-gateway-external",
  "--set",
  "ingress.sharedGateway.externalParent.namespace=kore-system",
];
export const internalGateway = [
  "--set",
  "ingress.internalGateway.name=kore-gateway",
  "--set",
  "ingress.internalGateway.namespace=kore-system",
];
export const externalGateway = [
  "--set",
  "ingress.externalGateway.name=kore-gateway-external",
  "--set",
  "ingress.externalGateway.namespace=kore-system",
];
export const listenerSets = [
  "--set",
  "features.service-listener-sets=true",
  "--set-json",
  'ingress.names={"internal":"auth.acme.kore.internal","public":[]}',
  "--set",
  "ingress.internalListenerSet.namespace=default",
];
export const databaseOperator = (namespace: string, podLabel: string) => [
  "--set",
  `ingress.databaseOperator.namespace=${namespace}`,
  "--set",
  `ingress.databaseOperator.podLabel=${podLabel}`,
];
export const meshProbe = (cidr: string) => [
  "--set",
  `ingress.meshProbeCIDR=${cidr}`,
];
export const flagOn = [
  "--set",
  "features.golden-path-ingress-limit=true",
  ...databaseOperator("cnpg-system", "cnpg.io/cluster"),
  ...meshProbe(probeAddress),
];
