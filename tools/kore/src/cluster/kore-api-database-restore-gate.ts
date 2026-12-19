import { featureEnabled, type Environment } from "../config/index.js";

export const kubeApiRestoreGateFlag = "kore-api-restore-gate";

export type KubeApiRestoreState =
  "not started" | "running" | "ended" | "failed";

export interface TenantSyncRequest {
  readonly tenant: string;
}

export interface TenantSyncDecision {
  readonly started: boolean;
  readonly message: string;
}

export type TenantSyncGate = (
  restore: KubeApiRestoreState,
  request: TenantSyncRequest,
) => TenantSyncDecision;

type NotEndedState = Exclude<KubeApiRestoreState, "ended">;

const nextStep: Record<NotEndedState, string> = {
  "not started":
    "Run the Kore API database restore, wait until it ends, then start the sync again.",
  running:
    "Wait until the Kore API database restore ends, then start the sync again.",
  failed:
    "Fix the cause of the failure, run the Kore API database restore again to the end, then start the sync again.",
};

function start(request: TenantSyncRequest): TenantSyncDecision {
  return {
    started: true,
    message: `The tenant sync for ${request.tenant} starts.`,
  };
}

function refuse(
  restore: NotEndedState,
  request: TenantSyncRequest,
): TenantSyncDecision {
  return {
    started: false,
    message: `No tenant sync starts for ${request.tenant} while the Kore API database restore is ${restore}. ${nextStep[restore]}`,
  };
}

function refuseFlagOff(
  environment: Pick<Environment, "name">,
  request: TenantSyncRequest,
): TenantSyncDecision {
  return {
    started: false,
    message: `No tenant sync starts for ${request.tenant}: ${kubeApiRestoreGateFlag} is off in ${environment.name}, so the Kore API database restore gate does not run. The flag turns on only through harness flag activate, after its live-run outcome is recorded.`,
  };
}

export const tenantSyncGate: TenantSyncGate = (restore, request) =>
  restore === "ended" ? start(request) : refuse(restore, request);

export function tenantSyncGateFor(
  environment: Pick<Environment, "name" | "features">,
): TenantSyncGate {
  if (featureEnabled(environment, kubeApiRestoreGateFlag)) {
    return tenantSyncGate;
  }
  return (_restore, request) => refuseFlagOff(environment, request);
}
