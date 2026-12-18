import {
  bumpChecklistPart,
  type BumpChecklistChecks,
  type BumpChecklistDecision,
} from "./delivery-pass-bump-checklist.js";
import {
  decided,
  readFlag,
  refused,
  skipped,
  type DeliveryPassEnvironment,
  type PartOutcome,
} from "./delivery-pass-outcome.js";
import {
  checkChangeScope,
  type ChangedFile,
  type ChangeKind,
} from "./change-scope.js";
import {
  orderQueue,
  type AppQueueState,
  type QueueItem,
} from "./delivery-queue.js";
import {
  checkFlagStateChange,
  type FlagStateChange,
  type FlagStateDecision,
  type FlagStatePorts,
} from "./flag-state-change.js";
import { queueFlag, queueOn } from "./queue-flag.js";
import {
  decideRevertWatch,
  type RevertWatchDecision,
  type RevertWatchObservation,
  type RevertWatchPorts,
} from "./revert-watch-decision.js";
import { revertWatchFlag, revertWatchOn } from "./revert-watch-flag.js";

export interface DeliveryPassInput {
  app: string;
  queueItems: readonly QueueItem[];
  queueState: AppQueueState;
  pullRequest: { kind: ChangeKind; files: readonly ChangedFile[] };
  flagState?: FlagStateChange;
  revert?: RevertWatchObservation;
}

export interface DeliveryPassPorts {
  checklist: BumpChecklistChecks;
  flagState: FlagStatePorts;
  revert: RevertWatchPorts;
}

export type { PartOutcome };

export interface JsonQueueItem {
  kind: QueueItem["kind"];
  app: string;
  id: string;
  arrivedAt: string;
}

export interface JsonQueueOrder {
  action: "ordered";
  next: JsonQueueItem | null;
  held: { item: JsonQueueItem; reason: string }[];
}

export interface DeliveryPassDecision {
  app: string;
  bumpChecklist: PartOutcome<BumpChecklistDecision>;
  queueOrder: PartOutcome<JsonQueueOrder>;
  changeScope: PartOutcome<{ verdict: "pass" }>;
  flagState: PartOutcome<Extract<FlagStateDecision, { action: "allowed" }>>;
  revertWatch: PartOutcome<Exclude<RevertWatchDecision, { action: "refused" }>>;
}

function toJsonItem(item: QueueItem): JsonQueueItem {
  return { ...item, arrivedAt: item.arrivedAt.toISOString() };
}

function queueOrderPart(
  environment: DeliveryPassEnvironment,
  input: DeliveryPassInput,
): PartOutcome<JsonQueueOrder> {
  if (!readFlag(() => queueOn(environment))) {
    return skipped(queueFlag);
  }
  const order = orderQueue(environment, input.queueItems, input.queueState);
  if (order.action === "refused") {
    return refused(order.reason);
  }
  return decided({
    action: "ordered",
    next: order.next === undefined ? null : toJsonItem(order.next),
    held: order.held.map((held) => ({
      item: toJsonItem(held.item),
      reason: held.reason,
    })),
  });
}

function changeScopePart(
  environment: DeliveryPassEnvironment,
  input: DeliveryPassInput,
): PartOutcome<{ verdict: "pass" }> {
  if (!readFlag(() => queueOn(environment))) {
    return skipped(queueFlag);
  }
  const result = checkChangeScope(
    environment,
    input.pullRequest.kind,
    input.pullRequest.files,
  );
  return result.verdict === "refuse"
    ? refused(result.reason)
    : decided({ verdict: "pass" });
}

async function flagStatePart(
  environment: DeliveryPassEnvironment,
  input: DeliveryPassInput,
  ports: FlagStatePorts,
): Promise<PartOutcome<Extract<FlagStateDecision, { action: "allowed" }>>> {
  if (!readFlag(() => queueOn(environment))) {
    return skipped(queueFlag);
  }
  if (input.flagState === undefined) {
    return refused(
      `no flag state change was given for ${input.app}, so the flag state check cannot decide. To fix: pass the old and new text of the flag state file of ${input.app} as flagState.`,
    );
  }
  const decision = await checkFlagStateChange(
    environment,
    input.flagState,
    ports,
  );
  return decision.action === "refused"
    ? refused(decision.reason)
    : decided(decision);
}

async function revertWatchPart(
  environment: DeliveryPassEnvironment,
  input: DeliveryPassInput,
  ports: RevertWatchPorts,
): Promise<PartOutcome<Exclude<RevertWatchDecision, { action: "refused" }>>> {
  if (!readFlag(() => revertWatchOn(environment))) {
    return skipped(revertWatchFlag);
  }
  if (input.revert === undefined) {
    return refused(
      `no bump was given for ${input.app}, so the revert watch cannot decide. To fix: pass the bumped release of ${input.app} and the time of its bump as revert.`,
    );
  }
  const decision = await decideRevertWatch(environment, input.revert, ports);
  return decision.action === "refused"
    ? refused(decision.reason)
    : decided(decision);
}

export async function decideDeliveryPass(
  environment: DeliveryPassEnvironment,
  input: DeliveryPassInput,
  ports: DeliveryPassPorts,
): Promise<DeliveryPassDecision> {
  return {
    app: input.app,
    bumpChecklist: await bumpChecklistPart(environment, ports.checklist),
    queueOrder: queueOrderPart(environment, input),
    changeScope: changeScopePart(environment, input),
    flagState: await flagStatePart(environment, input, ports.flagState),
    revertWatch: await revertWatchPart(environment, input, ports.revert),
  };
}
