import {
  loadRepository,
  platformPlan,
  type Repository,
  internalGateway,
} from "../src/config/index.js";

type Environment = Repository["environment"];

const registryPort = 30500;

export interface LocalPlatform {
  domain: string;
  registryHost: string;
  registry: string;
  registryPort: number;
  registryName: string;
  gatewayPort: number;
  hostPort: number;
}

export function platformOf(environment: Environment): LocalPlatform {
  const { domain, organizationId } = platformPlan(environment);
  const hostPort = environment.k3d?.ports[0]?.hostPort;
  if (hostPort === undefined) {
    throw new Error(
      `environment ${environment.name} publishes no k3d host port; the integration specs read it from environment.k3d.ports`,
    );
  }
  return {
    domain,
    registryHost: `registry.${domain}`,
    registry: `registry.${domain}:${registryPort}`,
    registryPort,
    registryName: `registry.${organizationId}.${domain}`,
    gatewayPort: internalGateway(environment).port,
    hostPort,
  };
}

export async function localPlatform(start?: string): Promise<LocalPlatform> {
  return platformOf((await loadRepository("local", start)).environment);
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
