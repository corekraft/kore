import { acmeDns01HelmArgs } from "./acme-dns01.js";
import { externalDnsHelmArgs } from "./external-dns.js";
import type { Environment } from "./types.js";

export function dnsHelmArgs(
  environment: Environment,
  component: string,
  env: NodeJS.ProcessEnv,
  suborgs: readonly string[] = [],
  foreignNames: readonly string[] = [],
): string[] {
  return [
    ...externalDnsHelmArgs(environment, component, env),
    ...acmeDns01HelmArgs(environment, component, env, suborgs, foreignNames),
  ];
}
