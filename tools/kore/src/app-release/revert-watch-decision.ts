import { featureEnabled, type Environment } from "../config/index.js";
import {
  effectiveWindowMinutes,
  type WindowedRelease,
} from "./revert-watch-window.js";

const revertDecisionFlag = "app-delivery-revert";
const millisecondsPerMinute = 60_000;

export interface ApplicationStatus {
  synced: boolean;
  healthy: boolean;
}

export interface ApplicationStatusPort {
  status(app: WindowedRelease): Promise<ApplicationStatus>;
}

export interface RevertWatchPorts {
  applicationStatus: ApplicationStatusPort;
}

export interface RevertWatchObservation {
  app: WindowedRelease;
  bumpedAt: Date;
  now: Date;
}

export type RevertWatchDecision =
  | { action: "wait" | "healthy" | "revert"; reason: string }
  | { action: "refused"; reason: string };

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function decideRevertWatch(
  environment: Pick<Environment, "features">,
  observation: RevertWatchObservation,
  ports: RevertWatchPorts,
): Promise<RevertWatchDecision> {
  if (!featureEnabled(environment, revertDecisionFlag)) {
    return {
      action: "refused",
      reason: `the revert watch refused the decision, because the flag ${revertDecisionFlag} is off. To fix: ${revertDecisionFlag} must be on in this environment, which only harness flag activate sets after a recorded live-run outcome.`,
    };
  }

  const name = observation.app.metadata.name;
  let status: ApplicationStatus;
  try {
    status = await ports.applicationStatus.status(observation.app);
  } catch (error) {
    return {
      action: "refused",
      reason: `the revert watch could not read the Argo CD status of ${name}: ${describe(error)}. To fix: make the Argo CD Application of ${name} readable, then decide again.`,
    };
  }

  if (status.synced && status.healthy) {
    return {
      action: "healthy",
      reason: `${name} is Synced and Healthy in Argo CD, so the bump needs no revert.`,
    };
  }

  let windowMinutes: number;
  try {
    windowMinutes = effectiveWindowMinutes(observation.app);
  } catch (error) {
    return {
      action: "refused",
      reason: `the revert watch could not read the revert window of ${name}: ${describe(error)}`,
    };
  }

  const windowEnd =
    observation.bumpedAt.getTime() + windowMinutes * millisecondsPerMinute;
  if (observation.now.getTime() < windowEnd) {
    return {
      action: "wait",
      reason: `${name} is not Synced and Healthy in Argo CD yet, and its ${windowMinutes} minute revert window has not ended, so the revert watch waits.`,
    };
  }

  return {
    action: "revert",
    reason: `${name} is not Synced and Healthy in Argo CD after its ${windowMinutes} minute revert window ended, so the bump is reverted.`,
  };
}
