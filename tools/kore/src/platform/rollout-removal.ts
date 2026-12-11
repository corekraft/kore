import type { Component } from "../config/index.js";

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
