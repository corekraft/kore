import type { Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import { afterExists } from "./readiness-existence.js";
import { NOT_YET_THERE } from "./readiness-poll.js";

const NAMESPACED = /^([a-z0-9-]+):(deployment\/[a-z0-9.-]+)$/;

interface Check {
  condition: string;
  run: (timeout: string) => Promise<void>;
}

export interface NamespacedContext {
  repository: { environment: { kubeContext: string } };
  runner: Runner;
  capture?: boolean;
  checkWithBase: (base: string[], resource: string) => Check;
}

export function namespacedCheck(
  { repository, runner, capture = false, checkWithBase }: NamespacedContext,
  entry: string,
): Check | undefined {
  const [, namespace, resource] = NAMESPACED.exec(entry) ?? [];
  if (namespace === undefined || resource === undefined) {
    return undefined;
  }
  const { kubeContext } = repository.environment;
  const base = ["--context", kubeContext, "--namespace", namespace];
  const check = afterExists(
    { runner, base, capture },
    resource,
    checkWithBase(base, resource),
  );
  const at = `--context ${kubeContext} --namespace ${namespace}`;
  const hint = (message: string): string => {
    if (NOT_YET_THERE.test(message)) {
      return `No controller made ${resource} in namespace ${namespace}. Run \`kubectl ${at} get events\` and read the log of the controller that makes it.`;
    }
    return message.includes("has no available replicas")
      ? `If it is at 0 replicas, its worker pool is at 0, and the brake may hold the pool there. Run \`kubectl ${at} get workerpools.ate.dev\` to see the replicas.`
      : `Run \`kubectl ${at} describe ${resource}\` to see the cause.`;
  };
  return {
    condition: `${check.condition} in namespace ${namespace}`,
    run: (timeout) =>
      check.run(timeout).catch((error: unknown) => {
        const message = errorMessage(error);
        throw new Error(`${message}. ${hint(message)}`, { cause: error });
      }),
  };
}
