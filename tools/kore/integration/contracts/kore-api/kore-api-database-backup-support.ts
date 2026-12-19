import assert from "node:assert/strict";

export const restoreStates = [
  "not started",
  "running",
  "ended",
  "failed",
] as const;

export type RestoreState = (typeof restoreStates)[number];

export interface SyncRequest {
  readonly tenant: string;
}

export interface SyncDecision {
  readonly started: boolean;
  readonly message: string;
}

export type SyncGate = (
  restore: RestoreState,
  request: SyncRequest,
) => SyncDecision;

export const tenantSync: SyncRequest = { tenant: "orders" };

function start(request: SyncRequest): SyncDecision {
  return {
    started: true,
    message: `The tenant sync for ${request.tenant} starts.`,
  };
}

function refuse(restore: RestoreState, request: SyncRequest): SyncDecision {
  return {
    started: false,
    message: `No tenant sync starts for ${request.tenant} while the Kore API database restore is ${restore}. Wait until the restore ends, then start the sync again.`,
  };
}

export const keepsRuleGate: SyncGate = (restore, request) =>
  restore === "ended" ? start(request) : refuse(restore, request);

export const breaksRuleGate: SyncGate = (restore, request) =>
  restore === "running" ? start(request) : refuse(restore, request);

export function assertRefusedBeforeEnd(
  gate: SyncGate,
  restore: RestoreState,
): SyncDecision {
  const decision = gate(restore, tenantSync);
  assert.equal(
    decision.started,
    false,
    `a tenant sync started while the Kore API database restore is ${restore}`,
  );
  assert.match(
    decision.message,
    /Kore API database restore/,
    "the refusal names the Kore API database restore",
  );
  return decision;
}
