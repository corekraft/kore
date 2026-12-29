import {
  featureEnabled,
  goldenPathAppImagesFlag,
  type Component,
  type Repository,
} from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import {
  FailFastError,
  withFailFast,
  type ReconcileOptions,
} from "./fail-fast.js";
import {
  desiredFingerprint,
  helmInputOption,
  helmReleaseArgs,
  type HelmRuntime,
} from "./fingerprint.js";
import {
  applyGoldenPathAppImages,
  assertAcmeTokenSecret,
  assertChartDelivery,
  assertGoldenPathDelivery,
  envOption,
  goldenPathDeliveryRelease,
  helmEnv,
  manifestSource,
  refuseMovedServiceNamespace,
  refuseRemovedPrimaryDatabase,
  releaseGatewayClassChange,
  withAbsoluteChart,
} from "./helm.js";
import {
  assertOwnedCrdsExist,
  errorMessage,
  externalDnsSecretVersion,
  helmReleaseStatus,
  kubernetesApiAddressVersion,
  rolloutLabelArgs,
  substrateSetupVersion,
} from "./probe.js";
import { waitFor } from "./readiness.js";
import { upgradeRecovering } from "./upgrade-recovery.js";

export { recoverUndeployedRelease } from "./upgrade-recovery.js";
export type { ReconcileOptions } from "./fail-fast.js";

export async function helmRuntime(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<HelmRuntime> {
  const read = [repository, runner, component] as const;
  return {
    secretVersion: await externalDnsSecretVersion(...read),
    setupVersion: await substrateSetupVersion(...read),
    apiAddressVersion: await kubernetesApiAddressVersion(...read),
  };
}

async function applyComponent(
  repository: Repository,
  runner: Runner,
  component: Component,
  watch: ReconcileOptions,
  deliveryInstalled: boolean,
): Promise<void> {
  if (component.kind === "manifest") {
    await runner.run(
      "kubectl",
      [
        "--context",
        repository.environment.kubeContext,
        "apply",
        "--server-side",
        "--field-manager=kore",
        "--recursive",
        "--filename",
        manifestSource(repository, component),
      ],
      { capture: false },
    );
    return;
  }
  assertChartDelivery(repository, component);
  assertGoldenPathDelivery(repository, component);
  if (featureEnabled(repository.environment, "service-namespace-move-guard")) {
    await refuseMovedServiceNamespace(repository, runner, component);
  }
  await refuseRemovedPrimaryDatabase(repository, runner, component);
  await assertAcmeTokenSecret(repository, runner, component);
  await releaseGatewayClassChange(repository, runner, component);
  const runtime = await helmRuntime(repository, runner, component);
  const labels = await rolloutLabelArgs(repository, runner, component, watch);
  const upgrade = () =>
    withFailFast(
      repository,
      runner,
      component,
      (guarded) =>
        guarded.run(
          "helm",
          withAbsoluteChart(repository, component, [
            ...helmReleaseArgs(repository, component, runtime),
            ...labels,
            "--description",
            desiredFingerprint(repository, component, runtime),
          ]),
          {
            capture: false,
            cwd: repository.root,
            ...envOption(helmEnv(repository, component)),
            ...helmInputOption(repository, component),
          },
        ),
      watch,
    );
  await upgradeRecovering(
    repository,
    runner,
    component,
    upgrade,
    deliveryInstalled,
  );
}

export async function reconcileComponent(
  repository: Repository,
  runner: Runner,
  component: Component,
  watch: ReconcileOptions = {},
  deliveryInstalled = false,
): Promise<void> {
  try {
    await applyComponent(
      repository,
      runner,
      component,
      watch,
      deliveryInstalled,
    );
    await withFailFast(
      repository,
      runner,
      component,
      (guarded) => waitFor(repository, guarded, component),
      watch,
    );
  } catch (error) {
    if (error instanceof FailFastError) {
      throw error;
    }
    throw new Error(
      `component ${component.name} failed to become ready: ${errorMessage(error)}`,
    );
  }
}

async function componentIsInstalled(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<boolean> {
  try {
    if (component.kind === "manifest") {
      if (!component.ownsCRDs.length) {
        return false;
      }
      await assertOwnedCrdsExist(repository, runner, component);
      return true;
    }
    return (
      (await helmReleaseStatus(repository, runner, component)) === "deployed"
    );
  } catch {
    return false;
  }
}

export async function releaseMatchesFingerprint(
  repository: Repository,
  runner: Runner,
  release: { name: string; namespace: string },
  fingerprint: string,
): Promise<boolean> {
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "helm",
      [
        "history",
        release.name,
        "--namespace",
        release.namespace,
        "--kube-context",
        repository.environment.kubeContext,
        "--output",
        "json",
      ],
      { capture: true },
    ));
  } catch (error) {
    if (
      error instanceof CommandError &&
      /release: not found/.test(error.result.stderr)
    ) {
      return false;
    }
    throw new Error(
      `cannot read the deployed state of release ${release.name} in ${release.namespace} (${repository.environment.kubeContext}) to check for drift: ${errorMessage(error)}. Check cluster access, then rerun.`,
    );
  }
  const revisions = JSON.parse(stdout) as {
    status?: string;
    description?: string;
  }[];
  const deployed = revisions.filter(({ status }) => status === "deployed");
  return deployed.at(-1)?.description === fingerprint;
}

async function releaseMatchesDesiredState(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<boolean> {
  return releaseMatchesFingerprint(
    repository,
    runner,
    component,
    desiredFingerprint(
      repository,
      component,
      await helmRuntime(repository, runner, component),
    ),
  );
}

async function withGoldenPathAppImages(
  repository: Repository,
  runner: Runner,
  component: Component,
): Promise<Repository> {
  return component.name === goldenPathDeliveryRelease &&
    featureEnabled(repository.environment, goldenPathAppImagesFlag)
    ? applyGoldenPathAppImages(repository, runner)
    : repository;
}

export async function reconcileIfNeeded(
  requested: Repository,
  runner: Runner,
  component: Component,
  watch: ReconcileOptions = {},
): Promise<void> {
  const repository = await withGoldenPathAppImages(
    requested,
    runner,
    component,
  );
  if (
    (await componentIsInstalled(repository, runner, component)) &&
    (component.kind === "manifest" ||
      (await releaseMatchesDesiredState(repository, runner, component)))
  ) {
    await withFailFast(
      repository,
      runner,
      component,
      (guarded) => waitFor(repository, guarded, component),
      watch,
    );
    return;
  }
  await reconcileComponent(repository, runner, component, watch);
}

export async function reconcileConfiguration(
  requested: Repository,
  runner: Runner,
  component: Component,
  watch: ReconcileOptions = {},
  deliveryInstalled = false,
): Promise<void> {
  const repository = await withGoldenPathAppImages(
    requested,
    runner,
    component,
  );
  if (
    component.kind !== "manifest" &&
    (await componentIsInstalled(repository, runner, component)) &&
    (await releaseMatchesDesiredState(repository, runner, component))
  ) {
    await withFailFast(
      repository,
      runner,
      component,
      (guarded) => waitFor(repository, guarded, component),
      watch,
    );
    return;
  }
  await reconcileComponent(
    repository,
    runner,
    component,
    watch,
    deliveryInstalled,
  );
}
