import type { Repository } from "../config/index.js";

const gatewayComponent = "kore-agent-substrate";

export function sandboxGrantsHelmArgs(
  repository: Partial<Pick<Repository, "environment" | "sandboxGrants">>,
  component: string,
): string[] {
  if (component !== gatewayComponent) {
    return [];
  }
  const loaded = repository.sandboxGrants ?? [];
  if (loaded.length > 0 && repository.environment?.name === "prod") {
    const names = loaded.map(({ name }) => name).join(", ");
    throw new Error(
      `The grant ${names} cannot render in prod. Turn agent-runtime-grants off in prod, or take the grant out of sandbox-grants.yaml.`,
    );
  }
  const grants = loaded.map(({ host, port, podPort, address }) => ({
    host,
    port,
    podPort,
    address,
  }));
  return ["--set-json", `egress.grants=${JSON.stringify(grants)}`];
}
