import { beforeEach, expect, test, vi } from "vitest";
import {
  enabledComponents,
  featureEnabled,
  helmInstalledComponents,
  isLocalProvider,
  platformRolloutRemoveFlag,
  startsAfterDelivery,
} from "../config/index.js";
import { platformUp } from "./up.js";
import { bootstrapControllers, orphanCheckDeferred } from "./bootstrap.js";
import {
  reconcileConfigurations,
  reconcileStagedConfigurations,
} from "./handover.js";
import { reconcileConfiguration, reconcileIfNeeded } from "./reconcile.js";
import { withFailFast } from "./fail-fast.js";
import { prepareConfigurationRelease } from "./release-prerequisites.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../config/index.js");
vi.mock("../cluster/index.js");
vi.mock("../images/index.js");
vi.mock("../security/index.js");
vi.mock("./admission-gate.js");
vi.mock("./apiserver-ready.js");
vi.mock("./bootstrap.js");
vi.mock("./enrollment.js");
vi.mock("./fail-fast.js");
vi.mock("./gated-release.js");
vi.mock("./gatekeeper-admission.js");
vi.mock("./handover.js");
vi.mock("./metrics-server-ownership.js");
vi.mock("./platform-state.js");
vi.mock("./portal-secrets.js");
vi.mock("./readiness-gate.js");
vi.mock("./recovery-hold-refusal.js");
vi.mock("./reconcile.js");
vi.mock("./release-prerequisites.js");

const runner = fakeRunner();
const repository = fakeRepository({ provider: "managed" });
const rolloutRemoveOn = (flag: string) => flag === platformRolloutRemoveFlag;

beforeEach(() => {
  vi.mocked(bootstrapControllers).mockImplementation(
    async (initial) => initial,
  );
  vi.mocked(featureEnabled).mockImplementation(() => false);
  vi.mocked(isLocalProvider).mockReturnValue(false);
  vi.mocked(orphanCheckDeferred).mockReturnValue(false);
  vi.mocked(startsAfterDelivery).mockReturnValue(true);
});

test("platform up hands onHost to the controllers and both configuration passes when the rollout-remove flag is on", async () => {
  vi.mocked(featureEnabled).mockImplementation((_env, flag) =>
    rolloutRemoveOn(flag),
  );

  await platformUp(repository, runner, { onHost: true });

  expect(bootstrapControllers).toHaveBeenCalledWith(
    repository,
    runner,
    expect.objectContaining({ onHost: true }),
  );
  expect(reconcileConfigurations).toHaveBeenCalledWith(repository, runner, {
    onHost: true,
  });
  expect(reconcileStagedConfigurations).toHaveBeenCalledWith(
    repository,
    runner,
    { onHost: true },
  );
});

test("platform up keeps onHost false in every pass while the rollout-remove flag is off", async () => {
  await platformUp(repository, runner, { onHost: true });

  expect(bootstrapControllers).toHaveBeenCalledWith(
    repository,
    runner,
    expect.objectContaining({ onHost: false }),
  );
  expect(reconcileConfigurations).toHaveBeenCalledWith(repository, runner, {
    onHost: false,
  });
  expect(reconcileStagedConfigurations).toHaveBeenCalledWith(
    repository,
    runner,
    { onHost: false },
  );
});

test("platform up gives no on-host option to a run that is not on-host", async () => {
  vi.mocked(featureEnabled).mockImplementation((_env, flag) =>
    rolloutRemoveOn(flag),
  );

  await platformUp(repository, runner);

  expect(reconcileConfigurations).toHaveBeenCalledWith(repository, runner, {
    onHost: false,
  });
});

test("staged configurations hand the on-host option to each configuration that starts after delivery", async () => {
  const keycloak = fakeComponent({
    name: "kore-platform-keycloak",
    phase: "configuration",
  });
  vi.mocked(enabledComponents).mockReturnValue([keycloak]);
  const { reconcileStagedConfigurations: stagedFor } = await vi.importActual<
    typeof import("./staged-configuration.js")
  >("./staged-configuration.js");

  await stagedFor(repository, runner, { onHost: true });

  expect(prepareConfigurationRelease).toHaveBeenCalledWith(
    repository,
    runner,
    keycloak,
  );
  expect(reconcileConfiguration).toHaveBeenCalledWith(
    repository,
    runner,
    keycloak,
    { onHost: true },
    true,
  );
});

test("configuration reconciles hand the on-host option to each configuration they reconcile", async () => {
  const policy = fakeComponent({ name: "policy", phase: "configuration" });
  vi.mocked(helmInstalledComponents).mockReturnValue([policy]);
  vi.mocked(startsAfterDelivery).mockReturnValue(false);
  const { reconcileConfigurations: configureFor } =
    await vi.importActual<typeof import("./handover.js")>("./handover.js");

  await configureFor(repository, runner, { onHost: true });

  expect(reconcileConfiguration).toHaveBeenCalledWith(
    repository,
    runner,
    policy,
    { onHost: true },
  );
});

test("bootstrap controllers hand the on-host option to the reconcile of each component", async () => {
  const argo = fakeComponent({ name: "kore-test-component", phase: "core" });
  vi.mocked(enabledComponents).mockReturnValue([argo]);
  const { bootstrapControllers: bootstrapFor } =
    await vi.importActual<typeof import("./bootstrap.js")>("./bootstrap.js");

  await bootstrapFor(repository, runner, {
    orphanCheck: "caller",
    onHost: true,
  });

  expect(reconcileIfNeeded).toHaveBeenCalledWith(repository, runner, argo, {
    onHost: true,
  });
});

test("bootstrap controllers without the on-host option give no on-host value to each component", async () => {
  const argo = fakeComponent({ name: "kore-test-component", phase: "core" });
  vi.mocked(enabledComponents).mockReturnValue([argo]);
  const { bootstrapControllers: bootstrapFor } =
    await vi.importActual<typeof import("./bootstrap.js")>("./bootstrap.js");

  await bootstrapFor(repository, runner, { orphanCheck: "caller" });

  const [, , , watch] = vi.mocked(reconcileIfNeeded).mock.calls[0] ?? [];
  expect(watch?.onHost ?? false).toBe(false);
});

test("a manifest reconcile passes the on-host option to the fail-fast watch", async () => {
  const crds = fakeComponent({ name: "crds", kind: "manifest" });
  const { reconcileConfiguration: configureOne } =
    await vi.importActual<typeof import("./reconcile.js")>("./reconcile.js");

  await configureOne(repository, runner, crds, { onHost: true });

  expect(withFailFast).toHaveBeenCalledWith(
    repository,
    runner,
    crds,
    expect.any(Function),
    { onHost: true },
  );
});
