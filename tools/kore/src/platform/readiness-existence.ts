import type { Runner } from "../runtime/index.js";
import { pollUntil, timeoutMilliseconds } from "./readiness-poll.js";

interface Check {
  condition: string;
  run: (timeout: string) => Promise<void>;
}

const OPERATOR_CREATED: readonly string[] = ["statefulset/keycloak"];

interface ExistenceContext {
  runner: Runner;
  base: string[];
  capture?: boolean;
}

function kubectlCheck(
  { runner, base, capture = false }: ExistenceContext,
  condition: string,
  args: (timeout: string) => string[],
): Check {
  return {
    condition,
    run: async (timeout) => {
      await runner.run("kubectl", [...base, ...args(timeout)], { capture });
    },
  };
}

export function afterExists(
  { runner, base }: ExistenceContext,
  resource: string,
  check: Check,
): Check {
  return {
    condition: `exists and ${check.condition}`,
    run: async (timeout) => {
      const deadline = Date.now() + timeoutMilliseconds(timeout);
      await pollUntil(timeout, async () => {
        await runner.run(
          "kubectl",
          [...base, "get", resource, "--output", "name"],
          { capture: true },
        );
        return undefined;
      });
      const remaining = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
      await check.run(`${remaining}s`);
    },
  };
}

export function existenceCheck(
  context: ExistenceContext,
  resource: string,
): Check | undefined {
  if (!OPERATOR_CREATED.includes(resource)) {
    return undefined;
  }
  return afterExists(
    context,
    resource,
    kubectlCheck(context, "rollout complete", (timeout) => [
      "rollout",
      "status",
      resource,
      `--timeout=${timeout}`,
    ]),
  );
}
