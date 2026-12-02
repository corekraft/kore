export interface UnblockEdge {
  readonly blocker: number;
  readonly blocked: number;
  readonly hotFile: boolean;
}

export interface UnblockInput {
  readonly edges: readonly UnblockEdge[];
  readonly open: ReadonlySet<number>;
}

export interface Unblock {
  readonly dependents: ReadonlySet<number>;
  readonly ready: ReadonlySet<number>;
}

export const unblockOf = (item: number, input: UnblockInput): Unblock => {
  const { open } = input;
  if (!open.has(item)) {
    return { dependents: new Set<number>(), ready: new Set<number>() };
  }
  const links = input.edges.filter((edge) => !edge.hotFile);
  const waitingOn = indexByBlocker(links);
  return {
    dependents: walkDependents(item, waitingOn, open),
    ready: readyDirect(item, links, waitingOn, open),
  };
};

function indexByBlocker(
  links: readonly UnblockEdge[],
): ReadonlyMap<number, readonly number[]> {
  const waitingOn = new Map<number, number[]>();
  for (const edge of links) {
    const waiting = waitingOn.get(edge.blocker) ?? [];
    waiting.push(edge.blocked);
    waitingOn.set(edge.blocker, waiting);
  }
  return waitingOn;
}

function walkDependents(
  item: number,
  waitingOn: ReadonlyMap<number, readonly number[]>,
  open: ReadonlySet<number>,
): Set<number> {
  const dependents = new Set<number>();
  const visited = new Set<number>([item]);
  const pending: number[] = [item];
  let current = pending.pop();
  while (current !== undefined) {
    for (const blocked of waitingOn.get(current) ?? []) {
      if (open.has(blocked) && !visited.has(blocked)) {
        visited.add(blocked);
        dependents.add(blocked);
        pending.push(blocked);
      }
    }
    current = pending.pop();
  }
  return dependents;
}

function readyDirect(
  item: number,
  links: readonly UnblockEdge[],
  waitingOn: ReadonlyMap<number, readonly number[]>,
  open: ReadonlySet<number>,
): Set<number> {
  const ready = new Set<number>();
  for (const direct of waitingOn.get(item) ?? []) {
    if (open.has(direct) && direct !== item && !ready.has(direct)) {
      const heldBack = links.some(
        (edge) =>
          edge.blocked === direct &&
          edge.blocker !== item &&
          open.has(edge.blocker),
      );
      if (!heldBack) {
        ready.add(direct);
      }
    }
  }
  return ready;
}
