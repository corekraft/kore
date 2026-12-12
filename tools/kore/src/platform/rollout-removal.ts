import { retainedResources } from "../cluster/index.js";
import {
  componentGatedOff,
  featureEnabled,
  platformRolloutRemoveFlag,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { assertNoOrphanedReleases } from "./gated-release.js";
import { uninstallGatedRelease } from "./gated-uninstall.js";
import { errorMessage } from "./probe.js";

export type RemovalComponent = Pick<
  Component,
  "name" | "namespace" | "ownsCRDs" | "ownsCRDGroups" | "dependencies"
>;

export type RetainedDataRead =
  { ok: true; resources: string[] } | { ok: false; error: string };

export interface RolloutRemovalInput {
  components: RemovalComponent[];
  offReleases: string[];
  labelledReleases: string[];
  retainedByNamespace: Record<string, RetainedDataRead>;
}

export interface RolloutRemoval {
  remove: string[];
  keep: { name: string; reason: string }[];
}

function checkRetainedReads(
  input: RolloutRemovalInput,
  components: Map<string, RemovalComponent>,
): void {
  for (const name of input.offReleases) {
    const component = components.get(name);
    if (component === undefined) {
      continue;
    }
    const read = input.retainedByNamespace[component.namespace];
    if (read === undefined) {
      throw new Error(
        `no retained data was read for namespace ${component.namespace}, the namespace of release ${name}; read it before the rollout selects releases to remove`,
      );
    }
    if (!read.ok) {
      throw new Error(
        `could not read retained data of namespace ${component.namespace}: ${read.error}. Nothing was removed; fix the read and run the rollout again.`,
      );
    }
  }
}

function keepReason(
  input: RolloutRemovalInput,
  component: RemovalComponent,
): string | undefined {
  const data = input.retainedByNamespace[component.namespace];
  const groups = component.ownsCRDGroups ?? [];
  if (!input.labelledReleases.includes(component.name)) {
    return "it was not added by the rollout timer";
  }
  if (data?.ok && data.resources.length > 0) {
    return `namespace ${component.namespace} holds retained data (${data.resources.join(", ")})`;
  }
  if (component.ownsCRDs.length > 0) {
    return `it owns CRD ${component.ownsCRDs.join(", ")}`;
  }
  if (groups.length > 0) {
    return `it owns CRD group ${groups.join(", ")}`;
  }
  return undefined;
}

function removalOrder(
  components: Map<string, RemovalComponent>,
  candidates: string[],
): string[] {
  const remaining = new Set(candidates);
  const order: string[] = [];
  while (remaining.size > 0) {
    const ready = [...remaining]
      .filter(
        (name) =>
          ![...remaining].some((other) =>
            components.get(other)?.dependencies.includes(name),
          ),
      )
      .sort();
    if (ready.length === 0) {
      throw new Error(
        `releases ${[...remaining].sort().join(", ")} depend on each other, so the rollout cannot order their removal. Nothing was removed; break the cycle by hand and run the rollout again.`,
      );
    }
    order.push(...ready);
    for (const name of ready) {
      remaining.delete(name);
    }
  }
  return order;
}

export function selectRolloutRemovals(
  input: RolloutRemovalInput,
): RolloutRemoval {
  const components = new Map(
    input.components.map((component) => [component.name, component]),
  );
  checkRetainedReads(input, components);
  const keep = new Map<string, string>();
  let candidates: string[] = [];
  for (const name of input.offReleases) {
    const component = components.get(name);
    const reason =
      component === undefined
        ? "it is not in the catalog, so its CRDs and dependents cannot be checked"
        : keepReason(input, component);
    if (reason === undefined) {
      candidates.push(name);
    } else {
      keep.set(name, reason);
    }
  }

  let stayed = true;
  while (stayed) {
    stayed = false;
    for (const name of candidates) {
      const dependent = input.components.find(
        (component) =>
          component.dependencies.includes(name) &&
          !candidates.includes(component.name),
      );
      if (dependent !== undefined) {
        keep.set(name, `${dependent.name} depends on it and stays`);
        candidates = candidates.filter((candidate) => candidate !== name);
        stayed = true;
        break;
      }
    }
  }

  return {
    remove: removalOrder(components, candidates),
    keep: [...keep].map(([name, reason]) => ({ name, reason })),
  };
}

const rolloutTimerSelector = "kore.dev/added-by=rollout-timer";

function labelledReleaseNames(stdout: string): string[] {
  let releases: unknown;
  try {
    releases = JSON.parse(stdout);
  } catch {
    releases = undefined;
  }
  if (!Array.isArray(releases)) {
    throw new Error(
      `helm list returned output that is not a JSON list of releases, so nothing was removed. Run helm list --all-namespaces --selector ${rolloutTimerSelector} --output json to see the output, then run the rollout again.`,
    );
  }
  return releases.map((release: unknown) =>
    String((release as { name: unknown }).name),
  );
}

async function retainedByNamespace(
  repository: Repository,
  runner: Runner,
  components: Component[],
): Promise<Record<string, RetainedDataRead>> {
  const reads: Record<string, RetainedDataRead> = {};
  for (const namespace of new Set(components.map((c) => c.namespace))) {
    try {
      const resources = await retainedResources(repository, runner, namespace);
      reads[namespace] = { ok: true, resources };
    } catch (error) {
      reads[namespace] = { ok: false, error: errorMessage(error) };
    }
  }
  return reads;
}

async function removeOffReleases(
  repository: Repository,
  runner: Runner,
): Promise<void> {
  const { components } = repository.catalog;
  const listing = await runner.run(
    "helm",
    [
      "list",
      "--all-namespaces",
      "--selector",
      rolloutTimerSelector,
      "--kube-context",
      repository.environment.kubeContext,
      "--output",
      "json",
    ],
    { capture: true },
  );
  const labelledReleases = labelledReleaseNames(listing.stdout);
  const offComponents = components.filter(
    (component) =>
      component.kind !== "manifest" &&
      componentGatedOff(repository.environment, component) &&
      labelledReleases.includes(component.name),
  );
  const plan = selectRolloutRemovals({
    components,
    offReleases: offComponents.map((component) => component.name),
    labelledReleases,
    retainedByNamespace: await retainedByNamespace(
      repository,
      runner,
      offComponents,
    ),
  });
  for (const name of plan.remove) {
    await uninstallGatedRelease(repository, runner, name, {
      yes: true,
      purgeData: false,
    });
    process.stdout.write(`removed ${name}\n`);
  }
  for (const { name, reason } of plan.keep) {
    process.stdout.write(`kept ${name}: ${reason}\n`);
  }
}

export async function checkOrphansOrRemove(
  repository: Repository,
  runner: Runner,
  onHost: boolean,
): Promise<void> {
  if (
    onHost &&
    featureEnabled(repository.environment, platformRolloutRemoveFlag)
  ) {
    await removeOffReleases(repository, runner);
    return;
  }
  await assertNoOrphanedReleases(repository, runner);
}
