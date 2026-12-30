import type { Repository } from "../config/index.js";

const gatewayComponent = "kore-agent-substrate";

export function sandboxGrantsHelmArgs(
  repository: Pick<Repository, "sandboxGrants">,
  component: string,
): string[] {
  if (component !== gatewayComponent) {
    return [];
  }
  const grants = (repository.sandboxGrants ?? []).map(
    ({ host, port, podPort, address }) => ({ host, port, podPort, address }),
  );
  return ["--set-json", `egress.grants=${JSON.stringify(grants)}`];
}
