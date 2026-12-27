import { CommandError, type Runner } from "../runtime/index.js";
import { APPLICATIONS } from "./readiness-argocd.js";
import {
  declaredPolicy,
  withSelfHealPaused,
} from "./resilience-outage-support.js";

export const constraintApplication = "kore-policy-constraints";

export interface ConstraintCluster {
  context: string;
  runner: Runner;
}

export async function applyConstraintFile(
  cluster: ConstraintCluster,
  file: string,
): Promise<void> {
  await cluster.runner.run(
    "kubectl",
    [
      "--context",
      cluster.context,
      "apply",
      "--server-side",
      "--force-conflicts",
      "--filename",
      file,
    ],
    { capture: true },
  );
}

export async function assertSelfHealOn(
  cluster: ConstraintCluster,
): Promise<void> {
  let stdout: string;
  try {
    stdout = (
      await cluster.runner.run(
        "kubectl",
        [
          "--context",
          cluster.context,
          "--namespace",
          "argocd",
          "get",
          `${APPLICATIONS}/${constraintApplication}`,
          "--output=json",
        ],
        { capture: true },
      )
    ).stdout;
  } catch (error) {
    if (error instanceof CommandError && /NotFound/.test(error.result.stderr)) {
      return;
    }
    throw error;
  }
  const document = JSON.parse(stdout) as {
    spec?: { syncPolicy?: { automated?: { selfHeal?: unknown } | null } };
  };
  if (document.spec?.syncPolicy?.automated?.selfHeal !== true) {
    throw new Error(
      `Self-heal is off on Application ${constraintApplication}, so Argo CD will not undo drift on it. Run kubectl --context ${cluster.context} --namespace argocd patch ${APPLICATIONS}/${constraintApplication} --type merge --patch '${JSON.stringify({ spec: { syncPolicy: { automated: declaredPolicy } } })}' to put the declared policy back.`,
    );
  }
}

export async function withConstraintSelfHealPaused<T>(
  cluster: ConstraintCluster & { log: (line: string) => void },
  body: () => Promise<T>,
): Promise<T> {
  const target = {
    context: cluster.context,
    runner: cluster.runner,
    application: constraintApplication,
    log: cluster.log,
  };
  let result: T;
  try {
    result = await withSelfHealPaused(target, body);
  } catch (error) {
    await assertSelfHealOn(cluster).catch((readError: unknown) => {
      throw new AggregateError(
        [error, readError],
        `the round trip failed, and the read-back of self-heal of ${constraintApplication} also failed: the first error is the round trip's, the second is the read-back's`,
      );
    });
    throw error;
  }
  await assertSelfHealOn(cluster);
  return result;
}
