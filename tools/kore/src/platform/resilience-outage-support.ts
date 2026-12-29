import { CommandError, type Runner } from "../runtime/index.js";
import { APPLICATIONS } from "./readiness-argocd.js";

export interface ApplicationTarget {
  context: string;
  runner: Runner;
  application: string;
  log: (line: string) => void;
}

export interface Document {
  spec?: { syncPolicy?: { automated?: unknown }; replicas?: number };
  status?: {
    sync?: { status?: string };
    history?: { id?: number; revision?: string; deployedAt?: string }[];
    operationState?: {
      phase?: string;
      startedAt?: string;
      operation?: { initiatedBy?: unknown };
    };
    availableReplicas?: number;
  };
}

export const declaredPolicy = { prune: false, selfHeal: true };

async function kubectl(runner: Runner, args: string[]): Promise<string> {
  return (await runner.run("kubectl", args, { capture: true })).stdout;
}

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

function absent(target: ApplicationTarget): string {
  return `Application ${target.application} does not exist in namespace argocd`;
}

async function readApplication(
  target: ApplicationTarget,
): Promise<Document | undefined> {
  try {
    const stdout = await kubectl(
      target.runner,
      argocdArgs(target.context, [
        "get",
        `${APPLICATIONS}/${target.application}`,
        "--output=json",
      ]),
    );
    return JSON.parse(stdout) as Document;
  } catch (error) {
    if (error instanceof CommandError && /NotFound/.test(error.result.stderr)) {
      return undefined;
    }
    throw error;
  }
}

function showApplication(target: ApplicationTarget, document: Document): void {
  const status = document.status ?? {};
  const operation = status.operationState;
  target.log(
    JSON.stringify({
      application: target.application,
      syncStatus: status.sync?.status,
      lastThreeHistory: (status.history ?? []).slice(-3),
      lastOperation: {
        phase: operation?.phase,
        startedAt: operation?.startedAt,
        initiatedBy: operation?.operation?.initiatedBy,
      },
    }),
  );
}

export async function printApplication(
  target: ApplicationTarget,
): Promise<void> {
  const document = await readApplication(target);
  if (document === undefined) {
    target.log(absent(target));
  } else {
    showApplication(target, document);
  }
}

async function restore(target: ApplicationTarget): Promise<void> {
  const args = patchArgs(target, declaredPolicy);
  await kubectl(target.runner, args).catch((error: unknown) => {
    throw new Error(
      `could not restore the automated sync policy of Application ${target.application}; self-heal is still off, and a new run of the outage test puts the declared policy back`,
      { cause: error },
    );
  });
}
export async function restoreDeclaredPolicy(
  target: ApplicationTarget,
): Promise<boolean> {
  const document = await readApplication(target);
  if (document === undefined || document.spec?.syncPolicy?.automated) {
    return false;
  }
  await kubectl(target.runner, patchArgs(target, declaredPolicy));
  return true;
}

export async function withSelfHealPaused<T>(
  target: ApplicationTarget,
  body: () => Promise<T>,
): Promise<T> {
  const document = await readApplication(target);
  if (document === undefined) {
    target.log(`${absent(target)}; running with no pause`);
    return await body();
  }
  showApplication(target, document);
  await kubectl(target.runner, patchArgs(target, null));
  let result: T;
  try {
    result = await body();
  } catch (error) {
    await restore(target).catch((restoreError: unknown) => {
      throw new AggregateError(
        [error, restoreError],
        `the body failed, and the automated sync policy of Application ${target.application} was not restored`,
      );
    });
    throw error;
  }
  await restore(target);
  return result;
}

export async function deploymentStatus(
  target: ApplicationTarget,
  namespace: string,
  deployment: string,
): Promise<Document> {
  const stdout = await kubectl(target.runner, [
    "--context",
    target.context,
    "--namespace",
    namespace,
    "get",
    `deployment/${deployment}`,
    "--output=json",
  ]);
  return JSON.parse(stdout) as Document;
}

export interface ReadinessRow {
  name: string;
  status: string;
  detail: string;
}

export function expectedOutageRows(present: boolean): string[] {
  return present
    ? ["kore-config-delivery", "opa-authorizer"]
    : ["opa-authorizer"];
}

export function outageSettled(
  notReady: readonly string[],
  expected: readonly string[],
): boolean {
  return (
    expected.every((name) => notReady.includes(name)) ||
    notReady.some((name) => !expected.includes(name))
  );
}

function isNotReady({ status }: ReadinessRow): boolean {
  return status !== "ready";
}

export function notReadyLines(rows: readonly ReadinessRow[]): string[] {
  return rows
    .filter(isNotReady)
    .map(({ name, status, detail }) => `${name} ${status}: ${detail}`);
}

export function notReadyNames(rows: readonly ReadinessRow[]): string[] {
  return rows
    .filter(isNotReady)
    .map(({ name }) => name)
    .sort();
}

const namedApplication = /Application ([^\s;]+) is \S+ and /g;

export function applicationNames(detail: string): string[] {
  return [...detail.matchAll(namedApplication)].flatMap(([, name]) =>
    name === undefined ? [] : [name],
  );
}

export async function applicationExists(
  target: ApplicationTarget,
): Promise<boolean> {
  return (await readApplication(target)) !== undefined;
}

export async function describeReplicas(
  target: ApplicationTarget,
  namespace: string,
  deployment: string,
): Promise<string> {
  const document = await deploymentStatus(target, namespace, deployment);
  return `spec.replicas ${document.spec?.replicas ?? "unset"} status.availableReplicas ${document.status?.availableReplicas ?? 0}`;
}
