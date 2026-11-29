// The platform chart's Helm arguments for one component, from the suborg names and the foreign
// names the repository holds (ADR 0161, ADR 0157). Kept beside helm.ts, whose line budget it frees.

import { platformHelmArgs, type Environment } from "../config/index.js";

/** The platform arguments a component takes; a repository with no suborg or foreign name passes empty lists. */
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
