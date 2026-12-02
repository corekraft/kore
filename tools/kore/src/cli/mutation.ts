import type { Repository } from "../config/index.js";
import {
  hostRoot,
  lockScope,
  withEnvironmentLock,
  withHostLease,
  withJournal,
} from "../runtime/index.js";
import type { Runner } from "../runtime/index.js";
import type { Mutate } from "./context.js";

interface MutationScope {
  command: string;
  action: string | undefined;
  mutations: readonly string[];
  environmentName: string;
  repository: Repository;
  runner: Runner;
}

const DEFAULT_LOCK_WAIT_MS = 10 * 60 * 1000;

const LOCAL_UP_LOCK_WAIT_MS = 30 * 60 * 1000;

export function lockWaitMs(
  command: string,
  action: string | undefined,
): number {
  const given = process.env.KORE_LOCK_WAIT_MS;
  if (given === undefined) {
    return command === "local" && action === "up"
      ? LOCAL_UP_LOCK_WAIT_MS
      : DEFAULT_LOCK_WAIT_MS;
  }
  if (!/^\d+$/.test(given)) {
    throw new Error(
      `KORE_LOCK_WAIT_MS must be a whole number of milliseconds, got "${given}"; unset it for the default`,
    );
  }
  return Number(given);
}

export function createMutate(scope: MutationScope): Mutate {
  const { command, action, mutations, repository, runner } = scope;
  const environment = scope.environmentName;
  return async (label, work) => {
    if (!mutations.includes(action ?? "")) {
      throw new Error(`unknown ${command} action: ${action ?? ""}`);
    }
    const waitMs = lockWaitMs(command, action);
    const locked = async () =>
      await withEnvironmentLock(
        hostRoot(),
        lockScope(repository.environment),
        async () =>
          await withJournal(
            {
              root: repository.root,
              environment,
              command: label,
              context: repository.environment.kubeContext,
            },
            runner,
            work,
          ),
        { waitMs },
      );
    return command === "local" && action === "up"
      ? await withHostLease(locked, { waitMs })
      : await locked();
  };
}
