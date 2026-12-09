import type { Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";

const POLL_MILLISECONDS = 250;

export const NOT_YET_THERE =
  /not found|no matches for kind|the server doesn't have a resource type/i;

function unitMilliseconds(unit: string | undefined): number {
  if (unit === "h") {
    return 3600000;
  }
  if (unit === "m") {
    return 60000;
  }
  return 1000;
}

export function timeoutMilliseconds(value: string): number {
  const match = value.match(/^(\d+)([smh])$/);
  if (!match) {
    return 10 * 60 * 1000;
  }
  return Number(match[1]) * unitMilliseconds(match[2]);
}

export function pause(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, POLL_MILLISECONDS));
}

export class ReadinessTimeout extends Error {}

export async function pollUntil(
  timeout: string,
  probe: () => Promise<string | undefined>,
): Promise<void> {
  const deadline = Date.now() + timeoutMilliseconds(timeout);
  while (true) {
    let reason: string | undefined;
    try {
      reason = await probe();
    } catch (error) {
      if (!NOT_YET_THERE.test(errorMessage(error))) {
        throw error;
      }
      reason = errorMessage(error);
    }
    if (reason === undefined) {
      return;
    }
    if (Date.now() >= deadline) {
      throw new ReadinessTimeout(reason);
    }
    await pause();
  }
}

const NO_STATUS_YET = /\.status\.conditions accessor error/;

export async function waitForConditions(
  kubeContext: string,
  runner: Runner,
  resource: string,
  conditions: readonly string[],
  timeout: string,
): Promise<void> {
  const deadline = Date.now() + timeoutMilliseconds(timeout);
  for (const condition of conditions) {
    while (true) {
      try {
        await runner.run(
          "kubectl",
          [
            "--context",
            kubeContext,
            "wait",
            `--for=condition=${condition}`,
            resource,
            `--timeout=${timeout}`,
          ],
          { capture: true },
        );
        break;
      } catch (error) {
        const message = errorMessage(error);
        if (
          !(NOT_YET_THERE.test(message) || NO_STATUS_YET.test(message)) ||
          Date.now() >= deadline
        ) {
          throw error;
        }
        await pause();
      }
    }
  }
}

const KUBECTL_WAIT_TIMED_OUT = /timed out waiting for the condition/i;

const TRANSIENT_API_ERROR =
  /connection to the server [^\n]*was refused|connection refused|Unable to connect to the server|EOF|TLS handshake timeout|ServiceUnavailable|\(503\)|i\/o timeout|timed out|Client\.Timeout/i;

export function isTransientApiError(message: string): boolean {
  return TRANSIENT_API_ERROR.test(message);
}

const CONTROL_PLANE_DROP: readonly RegExp[] = [
  /connection to the server [^\n]*was refused/i,
  /Unable to connect to the server: EOF/i,
  /previous attempt: EOF/i,
];

export function isControlPlaneDrop(message: string): boolean {
  return CONTROL_PLANE_DROP.some((pattern) => pattern.test(message));
}

export function controlPlaneRestartCause(kubeContext: string): string {
  const server = `${kubeContext}-server-0`;
  return `control-plane restart: the Kubernetes API dropped the connection (EOF or connection refused), so the k3s server ${server} restarted. Check its exit with docker logs ${server} (a level=fatal line names it) and docker inspect --format '{{.RestartCount}}' ${server}, then rerun kore local up.`;
}

export const RETRY_CAP = 6;

export interface RetryBudget {
  failedRetries: number;
}

export function retryBudget(): RetryBudget {
  return { failedRetries: 0 };
}

export async function failureAcrossBounds(
  bounds: string[],
  attempt: (bound: string) => Promise<void>,
  budget: RetryBudget = retryBudget(),
): Promise<string | undefined> {
  let failure: string | undefined;
  for (const [index, bound] of bounds.entries()) {
    if (index > 0 && budget.failedRetries >= RETRY_CAP) {
      return failure;
    }
    try {
      await attempt(bound);
      return undefined;
    } catch (error) {
      failure = errorMessage(error);
      if (index > 0) {
        budget.failedRetries += 1;
      }
      if (!(
        KUBECTL_WAIT_TIMED_OUT.test(failure) || isTransientApiError(failure)
      )) {
        return failure;
      }
    }
  }
  return failure;
}
