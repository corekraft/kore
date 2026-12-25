import type { Repository } from "../config/index.js";

const gatewayComponent = "kore-agent-substrate";

export function sandboxEgressHelmArgs(
  repository: Pick<Repository, "sandboxEgressHosts">,
  component: string,
): string[] {
  if (component !== gatewayComponent) {
    return [];
  }
  const hosts = repository.sandboxEgressHosts ?? [];
  return ["--set-json", `egress.hosts=${JSON.stringify(hosts)}`];
}
