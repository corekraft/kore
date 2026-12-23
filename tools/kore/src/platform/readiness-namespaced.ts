import type { Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import { afterExists } from "./readiness-existence.js";

const NAMESPACED = /^([a-z0-9-]+):(deployment\/[a-z0-9.-]+)$/;

interface Check {
  condition: string;
  run: (timeout: string) => Promise<void>;
}

interface NamespacedContext {
  repository: { environment: { kubeContext: string } };
  runner: Runner;
  capture?: boolean;
}

export function namespacedCheck(
  { repository, runner, capture = false }: NamespacedContext,
  entry: string,
): Check | undefined {
  const [, namespace, resource] = NAMESPACED.exec(entry) ?? [];
  if (namespace === undefined || resource === undefined) {
    return undefined;
  }
  const { kubeContext } = repository.environment;
  const base = ["--context", kubeContext, "--namespace", namespace];
  const check = afterExists({ runner, base, capture }, resource, {
    condition: "rollout complete",
    run: async (timeout) => {
      await runner.run(
        "kubectl",
        [...base, "rollout", "status", resource, `--timeout=${timeout}`],
        { capture },
      );
    },
  });
  return {
    condition: `${check.condition} in namespace ${namespace}`,
    run: (timeout) =>
      check.run(timeout).catch((error: unknown) => {
        throw new Error(
          `${errorMessage(error)}. Run \`kubectl --context ${kubeContext} --namespace ${namespace} describe ${resource}\` to see the cause.`,
          { cause: error },
        );
      }),
  };
}
