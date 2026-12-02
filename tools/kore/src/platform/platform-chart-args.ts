import { platformHelmArgs, type Environment } from "../config/index.js";

export function platformChartArgs(
  repository: {
    environment: Environment;
    suborgs?: readonly string[] | undefined;
    foreignNames?: readonly string[] | undefined;
  },
  component: { name: string },
): string[] {
  return platformHelmArgs(
    repository.environment,
    component.name,
    process.env,
    repository.suborgs ?? [],
    repository.foreignNames ?? [],
  );
}
