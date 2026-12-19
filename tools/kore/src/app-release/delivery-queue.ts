import { featureEnabled, type Environment } from "../config/index.js";

export const queueOrderFlag = "app-delivery-queue";

export type QueueKind = "revert" | "flag-off" | "bump" | "flag-on";

export interface QueueItem {
  kind: QueueKind;
  app: string;
  id: string;
  arrivedAt: Date;
}

export interface AppQueueState {
  bumpInFlight: boolean;
  bumpInRevertWindow: boolean;
}

export interface HeldItem {
  item: QueueItem;
  reason: string;
}

export type QueueOrder =
  | { action: "refused"; reason: string }
  | { action: "ordered"; next: QueueItem | undefined; held: HeldItem[] };

const kindRank: Record<QueueKind, number> = {
  revert: 0,
  "flag-off": 1,
  bump: 2,
  "flag-on": 3,
};

function byKindThenArrival(a: QueueItem, b: QueueItem): number {
  return (
    kindRank[a.kind] - kindRank[b.kind] ||
    a.arrivedAt.getTime() - b.arrivedAt.getTime()
  );
}

function heldReason(item: QueueItem, state: AppQueueState): string | undefined {
  if (item.kind !== "flag-on") {
    return undefined;
  }
  if (state.bumpInFlight) {
    return `flag-on ${item.id} for ${item.app} waits, because a bump is in flight. It merges once that bump lands and its revert window ends.`;
  }
  if (state.bumpInRevertWindow) {
    return `flag-on ${item.id} for ${item.app} waits, because a bump is in its revert window. It merges once that window ends.`;
  }
  return undefined;
}

export function orderQueue(
  environment: Pick<Environment, "features">,
  items: readonly QueueItem[],
  appState: AppQueueState,
): QueueOrder {
  if (!featureEnabled(environment, queueOrderFlag)) {
    return {
      action: "refused",
      reason: `the delivery queue refused the order, because the flag ${queueOrderFlag} is off. To fix: ${queueOrderFlag} must be on in this environment, which only harness flag activate sets after a recorded live-run outcome.`,
    };
  }

  const apps = [...new Set(items.map((queued) => queued.app))];
  if (apps.length > 1) {
    return {
      action: "refused",
      reason: `the delivery queue refused the order, because the items name ${apps.length} apps: ${apps.join(", ")}. To fix: call orderQueue once for each app, with that app's items and its own state.`,
    };
  }

  let next: QueueItem | undefined;
  const held: HeldItem[] = [];
  for (const queued of [...items].sort(byKindThenArrival)) {
    const reason = heldReason(queued, appState);
    if (reason !== undefined) {
      held.push({ item: queued, reason });
    } else if (next === undefined) {
      next = queued;
    }
  }
  return { action: "ordered", next, held };
}
