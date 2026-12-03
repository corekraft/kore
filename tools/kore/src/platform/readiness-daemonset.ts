import type { Runner } from "../runtime/index.js";

const STATUS_OUTPUT = "jsonpath={.status}";

interface DaemonSetStatus {
  desiredNumberScheduled?: number;
  numberReady?: number;
  numberUnavailable?: number;
  updatedNumberScheduled?: number;
}

function daemonSetFailure(status: DaemonSetStatus): string | undefined {
  const desired = status.desiredNumberScheduled ?? 0;
  const ready = status.numberReady ?? 0;
  const unavailable = status.numberUnavailable ?? 0;
  const updated = status.updatedNumberScheduled ?? 0;
  if (desired < 1) {
    return "desiredNumberScheduled is 0: no pods are scheduled (no node matches its nodeSelector or tolerations, or it is down)";
  }
  if (ready !== desired) {
    return `numberReady ${ready} of ${desired} desired`;
  }
  if (unavailable !== 0) {
    return `numberUnavailable is ${unavailable}`;
  }
  return updated === desired
    ? undefined
    : `updatedNumberScheduled ${updated} of ${desired} desired`;
}

export function withScheduledPods(
  { runner, base }: { runner: Runner; base: string[] },
  resource: string,
  rollout: { run: (timeout: string) => Promise<void> },
): {
  condition: string;
  run: (timeout: string) => Promise<void>;
} {
  return {
    condition: "rollout complete and every desired pod scheduled and ready",
    run: async (timeout) => {
      await rollout.run(timeout);
      const result = await runner.run(
        "kubectl",
        [...base, "get", resource, "--output", STATUS_OUTPUT],
        { capture: true },
      );
      let status: DaemonSetStatus;
      try {
        status = JSON.parse(result.stdout) as DaemonSetStatus;
      } catch {
        throw new Error(`${resource} status is not readable JSON`);
      }
      const failure = daemonSetFailure(status);
      if (failure) {
        throw new Error(`${resource} ${failure}`);
      }
    },
  };
}
