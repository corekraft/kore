import { beforeEach, expect, test, vi } from "vitest";
import {
  helmInstalledComponents,
  isLocalProvider,
  startsAfterDelivery,
  type Component,
  type Repository,
} from "../config/index.js";
import { CommandError } from "../runtime/index.js";
import { reconcileConfigurations } from "./handover.js";
import { helmReleaseStatus } from "./probe.js";
import { reconcileConfiguration } from "./reconcile.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("../config/index.js", () => import("./handover-support.js"));
vi.mock("./release-prerequisites.js", () => import("./handover-support.js"));
vi.mock("./probe.js", () => import("./handover-support.js"));
vi.mock("./reconcile.js", () => import("./handover-support.js"));
vi.mock("./readiness.js", () => import("./handover-support.js"));
vi.mock("./readiness-argocd.js", () => import("./handover-support.js"));

const core = fakeComponent({ name: "gate", phase: "core" });
const policy = fakeComponent({ name: "policy", phase: "configuration" });
const delivery = fakeComponent({
  name: "kore-config-delivery",
  phase: "configuration",
  namespace: "argocd",
  timeout: "5m",
});
const constraints = fakeComponent({
  name: "kore-policy-constraints",
  phase: "configuration",
  kind: "manifest",
  owner: "argocd",
  source: "infra/policies/gatekeeper/constraints",
});
const certificate = fakeComponent({
  name: "kore-local-tls",
  phase: "configuration",
  kind: "local-chart",
  owner: "argocd",
  chart: "infra/charts/platform-certificate",
});

const repository: Repository = fakeRepository({
  provider: "k3d",
  kubeContext: "k3d-kore-local",
});

const constraintsLine =
  "platform up leaves kore-policy-constraints to Argo CD; its source is infra/policies/gatekeeper/constraints.\n";
const certificateLine =
  "platform up leaves kore-local-tls to Argo CD; its source is infra/charts/platform-certificate.\n";
const localSummary =
  "To change one of them, merge the change of its source to main. Then run kore local fetch-lock --output <platform-charts.lock.json> --commit <merge-sha> and gh release download --pattern template-images.lock.json --dir <directory> and kore platform up --environment local --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>.\n";

function handedOver(...handed: Component[]): void {
  vi.mocked(helmInstalledComponents).mockImplementation(
    (_repository, deliveryInstalled) =>
      deliveryInstalled
        ? [core, policy, delivery]
        : [core, ...handed, delivery, policy],
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isLocalProvider).mockReturnValue(true);
  vi.mocked(startsAfterDelivery).mockReturnValue(false);
  vi.mocked(helmReleaseStatus).mockResolvedValue("deployed");
});

test("platform up names each component that Argo CD takes over with its source path, then gives the change command once", async () => {
  handedOver(constraints, certificate);
  const write = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  await reconcileConfigurations(repository, fakeRunner().runner);
  expect(write.mock.calls).toEqual([
    [constraintsLine],
    [certificateLine],
    [localSummary],
  ]);
  write.mockRestore();
});

test("platform up names one component that Argo CD takes over and gives the change command once", async () => {
  handedOver(certificate);
  const write = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  await reconcileConfigurations(repository, fakeRunner().runner);
  expect(write.mock.calls).toEqual([[certificateLine], [localSummary]]);
  write.mockRestore();
});

test("platform up prints no line when no component is handed to Argo CD", async () => {
  handedOver();
  const write = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  await reconcileConfigurations(repository, fakeRunner().runner);
  expect(write).not.toHaveBeenCalled();
  write.mockRestore();
});

test("platform up prints no line before kore-config-delivery is deployed, even when it is missing, and Helm keeps the release", async () => {
  handedOver(constraints);
  vi.mocked(helmReleaseStatus).mockRejectedValue(
    new CommandError("helm", ["status"], {
      stdout: "",
      stderr: "Error: release: not found",
      code: 1,
    }),
  );
  const write = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  await reconcileConfigurations(repository, fakeRunner().runner);
  expect(write).not.toHaveBeenCalled();
  expect(
    vi.mocked(reconcileConfiguration).mock.calls.map(([, , c]) => c.name),
  ).toEqual(["kore-policy-constraints", "kore-config-delivery", "policy"]);
  write.mockRestore();
});

test("on a managed environment the change command names the release lock and that environment's platform up", async () => {
  vi.mocked(isLocalProvider).mockReturnValue(false);
  handedOver(constraints);
  const managed = fakeRepository({
    name: "production",
    provider: "managed",
    kubeContext: "production-cluster",
  });
  const write = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  await reconcileConfigurations(managed, fakeRunner().runner);
  expect(write.mock.calls).toEqual([
    [constraintsLine],
    [
      "To change one of them, merge the change of its source to main. Then cut a release <vX.Y.Z> after the merge. Then run gh release download <vX.Y.Z> --pattern platform-charts.lock.json --dir <directory> and gh release download <vX.Y.Z> --pattern template-images.lock.json --dir <directory> and kore platform up --environment production --platform-chart-lock <platform-charts.lock.json> --platform-template-lock <template-images.lock.json>. Both locks must be of the same release.\n",
    ],
  ]);
  write.mockRestore();
});
