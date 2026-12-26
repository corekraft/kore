import { CommandError, type Runner } from "../runtime/index.js";
import { APPLICATIONS } from "./readiness-argocd.js";

export interface ApplicationTarget {
  context: string;
  runner: Runner;
  application: string;
  log: (line: string) => void;
}

interface Operation {
  phase?: string;
  startedAt?: string;
  operation?: { initiatedBy?: { username?: string; automated?: boolean } };
}

interface Application {
  spec?: { syncPolicy?: { automated?: unknown } };
  status?: {
    sync?: { status?: string };
    history?: { id?: number; revision?: string; deployedAt?: string }[];
    operationState?: Operation;
  };
}

interface Deployment {
  spec?: { replicas?: number };
  status?: { availableReplicas?: number };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function specAndStatusAreRecords(value: Record<string, unknown>): boolean {
  return ["spec", "status"].every(
    (field) => value[field] === undefined || isRecord(value[field]),
  );
}

function isApplication(value: unknown): value is Application {
  return isRecord(value) && specAndStatusAreRecords(value);
}

function isDeployment(value: unknown): value is Deployment {
  return isRecord(value) && specAndStatusAreRecords(value);
}

function parseDocument<T>(
  stdout: string,
  isType: (value: unknown) => value is T,
  what: string,
): T {
  const value: unknown = JSON.parse(stdout);
  if (!isType(value)) {
    throw new Error(
      `${what} is not the JSON object that this check reads; run kubectl get on it with --output=yaml to see its fields`,
    );
  }
  return value;
}

async function kubectl(runner: Runner, args: string[]): Promise<string> {
  return (await runner.run("kubectl", args, { capture: true })).stdout;
}

const declaredPolicy = { prune: false, selfHeal: true };

function argocdArgs(context: string, verb: string[]): string[] {
  return ["--context", context, "--namespace", "argocd", ...verb];
}

function patchArgs(target: ApplicationTarget, automated: unknown): string[] {
  return argocdArgs(target.context, [
    "patch",
    `${APPLICATIONS}/${target.application}`,
    "--type",
    "merge",
    "--patch",
    JSON.stringify({ spec: { syncPolicy: { automated } } }),
  ]);
}

async function readApplication(
  target: ApplicationTarget,
): Promise<Application> {
  const stdout = await kubectl(
    target.runner,
    argocdArgs(target.context, [
      "get",
      `${APPLICATIONS}/${target.application}`,
      "--output=json",
    ]),
  );
  return parseDocument(
    stdout,
    isApplication,
    `Application ${target.application}`,
  );
}

function starterOf(operation: Operation | undefined): string {
  const initiator = operation?.operation?.initiatedBy;
  if (initiator?.username) {
    return `user ${initiator.username}`;
  }
  return initiator?.automated ? "automated sync" : "unknown";
}

function showApplication(
  target: ApplicationTarget,
  document: Application,
): void {
  const status = document.status ?? {};
  const operation = status.operationState;
  target.log(
    `Application ${target.application} sync status: ${status.sync?.status ?? "unknown"}`,
  );
  for (const entry of (status.history ?? []).slice(-3)) {
    target.log(
      `  history id ${entry.id} revision ${entry.revision} deployed at ${entry.deployedAt}`,
    );
  }
  target.log(
    `Application ${target.application} last operation: phase ${operation?.phase ?? "none"}, started at ${operation?.startedAt ?? "unknown"}, started by ${starterOf(operation)}`,
  );
}

export async function printApplication(
  target: ApplicationTarget,
): Promise<void> {
  showApplication(target, await readApplication(target));
}

function patchCommand(target: ApplicationTarget, automated: unknown): string {
  const args = patchArgs(target, automated);
  const patch = args[args.length - 1] ?? "";
  return `kubectl ${args.slice(0, -1).join(" ")} '${patch}'`;
}

async function restore(
  target: ApplicationTarget,
  saved: unknown,
): Promise<void> {
  try {
    await kubectl(target.runner, patchArgs(target, saved));
  } catch (error) {
    throw new Error(
      `could not restore the automated sync policy of Application ${target.application}; run \`${patchCommand(target, saved)}\` to put it back`,
      { cause: error },
    );
  }
}

export async function withSelfHealPaused<T>(
  target: ApplicationTarget,
  body: () => Promise<T>,
): Promise<T> {
  let document: Application;
  try {
    document = await readApplication(target);
  } catch (error) {
    if (!(
      error instanceof CommandError && /NotFound/.test(error.result.stderr)
    )) {
      throw error;
    }
    target.log(
      `Application ${target.application} does not exist in namespace argocd; running with no pause`,
    );
    return await body();
  }
  showApplication(target, document);
  const saved = document.spec?.syncPolicy?.automated ?? null;
  if (saved === null) {
    throw new Error(
      `Application ${target.application} has no automated sync policy, so a stopped earlier run may have left self-heal off; run \`${patchCommand(target, declaredPolicy)}\` to put the declared policy back, then rerun`,
    );
  }
  await kubectl(target.runner, patchArgs(target, null));
  let result: T;
  try {
    result = await body();
  } catch (error) {
    await restore(target, saved).catch((restoreError: unknown) => {
      throw new AggregateError(
        [error, restoreError],
        `the body failed, and the automated sync policy of Application ${target.application} was not restored`,
      );
    });
    throw error;
  }
  await restore(target, saved);
  return result;
}

export async function describeReplicas(
  context: string,
  runner: Runner,
  namespace: string,
  deployment: string,
): Promise<string> {
  const document = parseDocument(
    await kubectl(runner, [
      "--context",
      context,
      "--namespace",
      namespace,
      "get",
      `deployment/${deployment}`,
      "--output=json",
    ]),
    isDeployment,
    `deployment/${deployment}`,
  );
  return `spec.replicas ${document.spec?.replicas ?? "unset"} status.availableReplicas ${document.status?.availableReplicas ?? 0}`;
}
