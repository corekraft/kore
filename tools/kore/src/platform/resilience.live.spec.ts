import assert from "node:assert/strict";
import test from "node:test";
import { assertExpectedCluster } from "../cluster/index.js";
import {
  enabledComponents,
  loadRepository,
  type Repository,
} from "../config/index.js";
import { findRoot } from "../config/index.js";
import {
  ProcessRunner,
  type Runner,
  liveEnvironment,
} from "../runtime/index.js";
import { scaleDeployment } from "./admission-probe.js";
import {
  applicationExists,
  applicationNames,
  type ApplicationTarget,
  deploymentStatus,
  describeReplicas,
  expectedOutageRows,
  notReadyLines,
  notReadyNames,
  outageSettled,
  printApplication,
  restoreDeclaredPolicy,
  withSelfHealPaused,
} from "./resilience-outage-support.js";
import { type ComponentStatus, platformStatus } from "./status.js";

const restartable = ["cert-manager", "gatekeeper", "crossplane"];

async function until<T>(
  description: string,
  attempt: () => Promise<T | undefined>,
  seconds = 300,
): Promise<T> {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    const result = await attempt();
    if (result !== undefined) {
      return result;
    }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  throw new Error(`timed out after ${seconds}s waiting for ${description}`);
}

async function brokenComponents(
  repository: Repository,
  runner: Runner,
  names: readonly string[],
): Promise<string[]> {
  const rows = await platformStatus(repository, runner, names);
  return rows
    .filter(({ status }) => status !== "ready")
    .map(({ name }) => name);
}

function deploymentOf(repository: Repository, component: string) {
  const entry = repository.catalog.components.find(
    ({ name }) => name === component,
  );
  const deployment = entry?.readiness
    .find((check) => check.startsWith("deployment/"))
    ?.split("/")[1];
  assert.ok(
    entry && deployment,
    `${component} has a deployment readiness check`,
  );
  return { namespace: entry.namespace, deployment };
}

async function rollout(
  repository: Repository,
  runner: Runner,
  namespace: string,
  deployment: string,
  action: "restart" | "status",
): Promise<void> {
  await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "--namespace",
      namespace,
      "rollout",
      action,
      `deployment/${deployment}`,
      ...(action === "status" ? ["--timeout=5m"] : []),
    ],
    { capture: true },
  );
}

const live = {
  concurrency: false,
  skip:
    process.env.KORE_RUN_LIVE !== "1"
      ? "set KORE_RUN_LIVE=1 to opt into a live local profile"
      : false,
  timeout: 20 * 60 * 1000,
};

type Step = (repository: Repository, runner: Runner) => Promise<void>;

async function session(beforeHealth: Step = async () => undefined) {
  const repository = await loadRepository(liveEnvironment(), await findRoot());
  const runner = new ProcessRunner();
  await assertExpectedCluster(repository, runner);
  await beforeHealth(repository, runner);
  const names = enabledComponents(repository).map(({ name }) => name);
  assert.deepEqual(
    await brokenComponents(repository, runner, names),
    [],
    "the platform must be healthy before the spec",
  );
  return { repository, runner, names };
}

for (const component of restartable) {
  test(
    `restarting the ${component} controller converges to a ready platform without manual repair`,
    live,
    async () => {
      const { repository, runner, names } = await session();
      const { namespace, deployment } = deploymentOf(repository, component);

      await rollout(repository, runner, namespace, deployment, "restart");
      await rollout(repository, runner, namespace, deployment, "status");

      await until("every component to report ready again", async () =>
        (await brokenComponents(repository, runner, names)).length === 0
          ? true
          : undefined,
      );
    },
  );
}

async function awaitOutage(
  repository: Repository,
  names: readonly string[],
  application: ApplicationTarget,
  workload: { namespace: string; deployment: string },
  expected: readonly string[],
): Promise<ComponentStatus[]> {
  try {
    return await until("status to report the outage", async () => {
      const rows = await platformStatus(repository, application.runner, names);
      const replicas = await describeReplicas(
        application,
        workload.namespace,
        workload.deployment,
      );
      for (const line of notReadyLines(rows)) {
        application.log(`${new Date().toISOString()} ${line}`);
      }
      application.log(`${new Date().toISOString()} ${replicas}`);
      return outageSettled(notReadyNames(rows), expected) ? rows : undefined;
    });
  } catch (error) {
    await printApplication(application).catch((printError: unknown) =>
      application.log(
        `could not read Application opa-authorizer: ${String(printError)}`,
      ),
    );
    throw error;
  }
}

function assertOutageRows(
  rows: readonly ComponentStatus[],
  expected: readonly string[],
): void {
  assert.deepEqual(notReadyNames(rows), expected);
  if (expected.includes("kore-config-delivery")) {
    const delivery = rows.find(({ name }) => name === "kore-config-delivery");
    assert.deepEqual(applicationNames(delivery?.detail ?? ""), [
      "opa-authorizer",
    ]);
  }
}

function authorizerTarget(repository: Repository, runner: Runner) {
  return {
    context: repository.environment.kubeContext,
    runner,
    application: "opa-authorizer",
    log: (line: string) => console.log(line),
  };
}

test(
  "an OPA authorizer outage is reported degraded for the authorizer, and for config delivery while its Application exists, then recovers",
  live,
  async () => {
    const { repository, runner, names } = await session(async (repo, run) => {
      const target = authorizerTarget(repo, run);
      if (await restoreDeclaredPolicy(target)) {
        const { namespace, deployment } = deploymentOf(repo, "opa-authorizer");
        await until("the authorizer to have available replicas", async () => {
          const { status } = await deploymentStatus(
            target,
            namespace,
            deployment,
          );
          return (status?.availableReplicas ?? 0) > 0 ? true : undefined;
        });
      }
    });
    const { namespace, deployment } = deploymentOf(
      repository,
      "opa-authorizer",
    );
    const { stdout } = await runner.run(
      "kubectl",
      [
        "--context",
        repository.environment.kubeContext,
        "--namespace",
        namespace,
        "get",
        `deployment/${deployment}`,
        "--output=jsonpath={.spec.replicas}",
      ],
      { capture: true },
    );
    const original = Number(stdout.trim());
    assert.ok(original >= 1, "the authorizer must be running before the spec");

    const application = authorizerTarget(repository, runner);
    const scale = (replicas: number) =>
      scaleDeployment(repository, runner, namespace, deployment, replicas);

    try {
      await withSelfHealPaused(application, async () => {
        const expected = expectedOutageRows(
          await applicationExists(application),
        );
        try {
          await scale(0);
          const rows = await awaitOutage(
            repository,
            names,
            application,
            { namespace, deployment },
            expected,
          );
          assertOutageRows(rows, expected);
        } finally {
          await scale(original);
        }
      });
    } finally {
      await rollout(repository, runner, namespace, deployment, "status");
    }

    await until("every component to report ready again", async () =>
      (await brokenComponents(repository, runner, names)).length === 0
        ? true
        : undefined,
    );
  },
);
