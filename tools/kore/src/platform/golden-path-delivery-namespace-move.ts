import {
  featureEnabled,
  type Component,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import {
  claimsKeptThroughSync,
  serviceRecords,
  type ServiceRecord,
} from "./golden-path-delivery-database-claims.js";

const partOf = "app.kubernetes.io/part-of";

export function deliveredNamespace(
  record: ServiceRecord,
  environment: string,
  suborgTenancy: boolean,
): string {
  return suborgTenancy ? record.organization : `${record.name}--${environment}`;
}

interface Resource {
  metadata: {
    namespace: string;
    labels?: Record<string, string>;
  };
}

interface Placement {
  service: string;
  namespace: string;
}

async function placedResources(
  repository: Repository,
  runner: Runner,
): Promise<Placement[]> {
  const context = repository.environment.kubeContext;
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "kubectl",
      [
        "--context",
        context,
        "get",
        "deployments.apps,services,serviceaccounts",
        "--all-namespaces",
        "--selector",
        partOf,
        "--output",
        "json",
      ],
      { capture: true },
    ));
  } catch (error) {
    if (!(error instanceof CommandError)) {
      throw error;
    }
    throw new Error(
      `could not read the resources of the services in ${context}, so kore cannot tell whether this delivery moves a service out of the namespace it holds; check the cluster with kubectl --context ${context} get deployments.apps,services,serviceaccounts --all-namespaces --selector ${partOf} and rerun: ${error.result.stderr.trim()}`,
    );
  }
  const placements: Placement[] = [];
  for (const { metadata } of (JSON.parse(stdout) as { items: Resource[] })
    .items) {
    const service = metadata.labels?.[partOf];
    if (service !== undefined) {
      placements.push({ service, namespace: metadata.namespace });
    }
  }
  return placements;
}

export async function refuseMovedServiceNamespace(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  const golden = repository.goldenPathDelivery;
  if (component.name !== "kore-golden-path-delivery" || golden === undefined) {
    return;
  }
  const records = await serviceRecords(repository, runner, golden.revision);
  const placements = await placedResources(repository, runner);
  const claims = await claimsKeptThroughSync(repository, runner);
  const suborgs = featureEnabled(repository.environment, "suborg-tenancy");
  const refused: string[] = [];
  for (const record of records) {
    const desired = deliveredNamespace(record, golden.environment, suborgs);
    const held = new Set([
      ...placements
        .filter(({ service }) => service === record.name)
        .map(({ namespace }) => namespace),
      ...claims
        .filter(
          ({ metadata }) =>
            metadata.name === `${record.name}-db` ||
            metadata.labels?.[partOf] === record.name,
        )
        .map(({ metadata }) => metadata.namespace),
    ]);
    held.delete(`${record.organization}--preview`);
    for (const old of held) {
      if (old !== desired) {
        refused.push(
          `${record.file}: service ${record.name} has resources or a database claim in ${old}, and this delivery would place it in ${desired}; kore moves and deletes nothing, so this apply is refused. Keep the service in ${old}: set spec.organization and the suborg-tenancy flag to match it, or empty ${old} under its own decision, then rerun`,
        );
      }
    }
  }
  if (refused.length > 0) {
    throw new Error(refused.join("\n"));
  }
}
