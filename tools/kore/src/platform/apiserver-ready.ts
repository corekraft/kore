import {
  apiserverReadyFlag,
  featureEnabled,
  type Component,
  type Repository,
} from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import { ReadinessTimeout, pollUntil } from "./readiness-poll.js";

const BOUND = "3m";
const READYZ = "/readyz";
const STARTING =
  /connection to the server [^\n]*was refused|connection refused|Unable to connect to the server|EOF|TLS handshake timeout|ServiceUnavailable|\(503\)|i\/o timeout|timed out|Client\.Timeout/i;

export async function waitForApiserverReady(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<void> {
  if (!featureEnabled(repository.environment, apiserverReadyFlag)) {
    return;
  }
  const context = repository.environment.kubeContext;
  const started = Date.now();
  try {
    await pollUntil(BOUND, async () => {
      try {
        const { stdout } = await runner.run(
          "kubectl",
          ["--context", context, "get", "--raw", READYZ],
          { capture: true },
        );
        return stdout.trim() === "ok"
          ? undefined
          : `/readyz replied: ${stdout.trim()}`;
      } catch (error) {
        if (STARTING.test(errorMessage(error))) {
          return errorMessage(error);
        }
        throw error;
      }
    });
  } catch (error) {
    if (!(error instanceof ReadinessTimeout)) {
      throw error;
    }
    throw new Error(
      `the Kubernetes API server of ${context} was not ready within ${BOUND}, so the ${component.name} rollout was not started: ${error.message}. The controllers crash when they cannot reach it. Run kubectl --context ${context} get --raw /readyz and check the k3s server container (docker logs ${context}-server-0), then rerun kore local up.`,
    );
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  process.stderr.write(
    `apiserver ready before ${component.name} rollout (${seconds}s)\n`,
  );
}
