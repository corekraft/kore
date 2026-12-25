import {
  componentGatedOff,
  enabledComponents,
  type Component,
  type Repository,
} from "../config/index.js";
import { managedNamespaces } from "./gated-release.js";
import type { Runner } from "../runtime/index.js";
import { enrollmentLabel } from "./image-inventory.js";

export { ensureServiceNamespace } from "./service-namespace.js";

export const enrollmentFieldManager = "kore-enrollment";

export const meshFieldManager = "kore-mesh-enrollment";
const ambientLabel = "istio.io/dataplane-mode";

export const sharedGatewayFieldManager = "kore-shared-gateway-enrollment";

function sharedGatewayOn(repository: Repository): boolean {
  return repository.environment.features?.["platform-shared-gateway"] === true;
}

interface NamespaceList {
  items?: {
    metadata: {
      name: string;
      labels?: Record<string, string>;
      managedFields?: { manager?: string }[];
    };
  }[];
}

interface LabelOwner {
  label: string;
  value: string;
  manager: string;
}

const sharedGatewayOwner: LabelOwner = {
  label: "platform.kore.dev/shared-gateway",
  value: "true",
  manager: sharedGatewayFieldManager,
};
const imageOwner: LabelOwner = {
  label: enrollmentLabel,
  value: "true",
  manager: enrollmentFieldManager,
};
const meshOwner: LabelOwner = {
  label: ambientLabel,
  value: "ambient",
  manager: meshFieldManager,
};

async function apply(
  repository: Repository,
  runner: Runner,
  name: string,
  labelled: boolean,
  owner: LabelOwner = imageOwner,
): Promise<void> {
  const labels = labelled
    ? `\n  labels:\n    ${owner.label}: ${JSON.stringify(owner.value)}`
    : "";
  await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "apply",
      "--server-side",
      `--field-manager=${owner.manager}`,
      "--filename",
      "-",
    ],
    {
      capture: true,
      input: `apiVersion: v1\nkind: Namespace\nmetadata:\n  name: ${name}${labels}\n`,
    },
  );
}

export async function enrollPlatformNamespaces(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  const { environment } = repository;
  const exempt = environment.enrollmentExemptions ?? {};
  const desired =
    environment.imageInventory === "enforce"
      ? (await managedNamespaces(repository, runner))
          .filter((namespace) => !(namespace in exempt))
          .sort()
      : [];
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      environment.kubeContext,
      "get",
      "namespaces",
      "--show-managed-fields",
      "-o",
      "json",
    ],
    { capture: true },
  );
  const existing = new Map(
    ((JSON.parse(stdout) as NamespaceList).items ?? []).map((ns) => [
      ns.metadata.name,
      ns.metadata,
    ]),
  );
  const missing = desired.filter((namespace) => !existing.has(namespace));
  if (missing.length) {
    throw new Error(
      `cannot enroll platform namespace ${missing.join(", ")}: namespace ${missing.join(", ")} does not exist. Its release did not create it; fix that release and rerun kore platform up`,
    );
  }
  for (const namespace of desired) {
    if (existing.get(namespace)?.labels?.[enrollmentLabel] !== "true") {
      await apply(repository, runner, namespace, true);
    }
  }
  const wanted = new Set(desired);
  for (const [namespace, metadata] of existing) {
    if (
      !wanted.has(namespace) &&
      metadata.managedFields?.some(
        ({ manager }) => manager === enrollmentFieldManager,
      )
    ) {
      await apply(repository, runner, namespace, false);
    }
  }
  await enrollOwned(runner, repository, existing, {
    owner: meshOwner,
    purpose: "in the mesh",
    namespaces: enabledComponents(repository)
      .filter(({ meshEnrolled }) => meshEnrolled)
      .map(({ namespace }) => namespace),
  });
  await enrollOwned(runner, repository, existing, {
    owner: sharedGatewayOwner,
    purpose: "for the shared Gateway",
    namespaces: sharedGatewayNamespaces(repository),
  });
}

function attachesSharedGatewayRoute(
  repository: Repository,
  { sharedGatewayRoutes, sharedGatewayRouteFlag }: Component,
): boolean {
  return (
    sharedGatewayOn(repository) &&
    sharedGatewayRoutes === true &&
    (sharedGatewayRouteFlag === undefined ||
      repository.environment.features?.[sharedGatewayRouteFlag] === true)
  );
}

function sharedGatewayNamespaces(repository: Repository): string[] {
  return enabledComponents(repository)
    .filter((component) => attachesSharedGatewayRoute(repository, component))
    .map(({ namespace }) => namespace);
}

export async function enrollSharedGatewayRoute(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  if (attachesSharedGatewayRoute(repository, component)) {
    await apply(
      repository,
      runner,
      component.namespace,
      true,
      sharedGatewayOwner,
    );
  }
}

const enrolledBeforeItsRelease = new Set(["kore-agent-runtime"]);

export async function enrollBeforeRelease(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  const { environment } = repository;
  if (
    enrolledBeforeItsRelease.has(component.name) &&
    environment.imageInventory === "enforce" &&
    !(component.namespace in (environment.enrollmentExemptions ?? {})) &&
    !componentGatedOff(environment, component)
  ) {
    await apply(repository, runner, component.namespace, true);
  }
}

type Existing = Map<
  string,
  { labels?: Record<string, string>; managedFields?: { manager?: string }[] }
>;

async function enrollOwned(
  runner: Runner,
  repository: Repository,
  existing: Existing,
  target: { owner: LabelOwner; purpose: string; namespaces: string[] },
): Promise<void> {
  const { owner, purpose } = target;
  const desired = [...new Set(target.namespaces)].sort();
  const missing = desired.filter((namespace) => !existing.has(namespace));
  if (missing.length) {
    throw new Error(
      `cannot enroll platform namespace ${missing.join(", ")} ${purpose}: namespace ${missing.join(", ")} does not exist. Its release did not create it; fix that release and rerun kore platform up`,
    );
  }
  for (const namespace of desired) {
    if (existing.get(namespace)?.labels?.[owner.label] !== owner.value) {
      await apply(repository, runner, namespace, true, owner);
    }
  }
  const wanted = new Set(desired);
  for (const [namespace, metadata] of existing) {
    if (
      !wanted.has(namespace) &&
      metadata.managedFields?.some(({ manager }) => manager === owner.manager)
    ) {
      await apply(repository, runner, namespace, false, owner);
    }
  }
}
