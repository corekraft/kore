import { namespacedEntry } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import { afterExists } from "./readiness-existence.js";
import { NOT_YET_THERE } from "./readiness-poll.js";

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

const workerPoolEntry = "agent-sandbox-workers:deployment/agent-runtime";

const poolAtZero = (at: string) =>
  `The brake, a stop of all sandboxes by hand, may hold the WorkerPool agent-runtime at 0 replicas: run \`kubectl ${at} get workerpools.ate.dev agent-runtime\`, and ask who stopped the sandboxes before you set its spec.replicas back to 1, the value in infra/charts/platform-substrate/templates/agent-runtime-sandboxes.yaml.`;

export function namespacedCheck(
  { repository, runner, capture = false, checkWithBase }: NamespacedContext,
  entry: string,
): Check | undefined {
  const named = namespacedEntry(entry);
  if (named === undefined) {
    return undefined;
  }
  const { namespace, resource } = named;
  const { kubeContext } = repository.environment;
  const base = ["--context", kubeContext, "--namespace", namespace];
  const check = afterExists(
    { runner, base, capture },
    resource,
    checkWithBase(base, resource),
  );
  const at = `--context ${kubeContext} --namespace ${namespace}`;
  const described = `Run \`kubectl ${at} describe ${resource}\` to see the cause.`;
  const hint = (message: string): string => {
    if (NOT_YET_THERE.test(message)) {
      return `No controller made ${resource} in namespace ${namespace}. Run \`kubectl ${at} get events\` and read the log of the controller that makes it.`;
    }
    return entry === workerPoolEntry &&
      message.includes("has no available replicas")
      ? `${described} ${poolAtZero(at)}`
      : described;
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
