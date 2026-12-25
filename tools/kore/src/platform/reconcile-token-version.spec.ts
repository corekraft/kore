import { beforeEach, expect, test, vi } from "vitest";
import { withFailFast } from "./fail-fast.js";
import { desiredFingerprint, helmReleaseArgs } from "./fingerprint.js";
import { envOption, helmEnv, withAbsoluteChart } from "./helm.js";
import {
  externalDnsSecretVersion,
  helmReleaseStatus,
  kubernetesApiAddressVersion,
  rolloutLabelArgs,
  substrateSetupVersion,
} from "./probe.js";
import { reconcileComponent, reconcileIfNeeded } from "./reconcile.js";
import {
  fakeComponent,
  fakeRepository,
  fakeRunner,
} from "./platform-support.js";

vi.mock("./fail-fast.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./fail-fast.js")>()),
  withFailFast: vi.fn(),
}));
vi.mock("./fingerprint.js");
vi.mock("./helm.js");
vi.mock("./probe.js");
vi.mock("./readiness.js");
vi.mock("./release-recovery.js");

const repository = fakeRepository();
const externalDns = fakeComponent({ name: "external-dns" });
const deployed = (description: string) =>
  JSON.stringify([{ revision: 1, status: "deployed", description }]);

beforeEach(() => {
  vi.mocked(rolloutLabelArgs).mockResolvedValue([]);
  vi.mocked(withFailFast).mockImplementation((_repo, runner, _c, run) =>
    run(runner),
  );
  vi.mocked(desiredFingerprint).mockReturnValue("fp-desired");
  vi.mocked(externalDnsSecretVersion).mockResolvedValue(undefined);
  vi.mocked(helmReleaseArgs).mockImplementation((_repo, c) => [
    "upgrade",
    c.name,
  ]);
  vi.mocked(helmEnv).mockReturnValue(undefined);
  vi.mocked(envOption).mockReturnValue({});
  vi.mocked(withAbsoluteChart).mockImplementation((_repo, _c, args) => args);
  vi.mocked(helmReleaseStatus).mockResolvedValue("deployed");
});

test("an external-dns release is upgraded with the live token version as its pod-template marker, and its fingerprint covers the marker", async () => {
  const { runner } = fakeRunner();
  vi.mocked(externalDnsSecretVersion).mockResolvedValue("0123456789abcdef");
  await reconcileComponent(repository, runner, externalDns);
  expect(externalDnsSecretVersion).toHaveBeenCalledWith(
    repository,
    runner,
    externalDns,
  );
  expect(helmReleaseArgs).toHaveBeenCalledWith(repository, externalDns, {
    secretVersion: "0123456789abcdef",
  });
  expect(desiredFingerprint).toHaveBeenCalledWith(repository, externalDns, {
    secretVersion: "0123456789abcdef",
  });
});

test("a release with no token version is upgraded with no marker, as it was before the external-dns flag", async () => {
  const chart = fakeComponent();
  const { runner } = fakeRunner();
  await reconcileComponent(repository, runner, chart);
  expect(helmReleaseArgs).toHaveBeenCalledWith(repository, chart, {});
  expect(desiredFingerprint).toHaveBeenCalledWith(repository, chart, {});
});

test("a rotated token version is a new desired state, so an external-dns release deployed from the old token is upgraded, not only waited on", async () => {
  vi.mocked(externalDnsSecretVersion).mockResolvedValue("new-version");
  vi.mocked(desiredFingerprint).mockImplementation((_repo, _c, runtime) =>
    runtime?.secretVersion === "new-version" ? "fp-new" : "fp-desired",
  );
  const { runner, run } = fakeRunner(() => deployed("fp-desired"));
  await reconcileIfNeeded(repository, runner, externalDns);
  expect(run.mock.calls.map(([, args]) => args[0])).toEqual([
    "history",
    "upgrade",
  ]);
});

test("the service release carries the version of the substrate setup into its upgrade and its fingerprint", async () => {
  const service = fakeComponent({ name: "kore-agent-runtime" });
  const { runner } = fakeRunner();
  vi.mocked(substrateSetupVersion).mockResolvedValue("fedcba9876543210");

  await reconcileComponent(repository, runner, service);

  expect(substrateSetupVersion).toHaveBeenCalledWith(
    repository,
    runner,
    service,
  );
  expect(helmReleaseArgs).toHaveBeenCalledWith(repository, service, {
    setupVersion: "fedcba9876543210",
  });
  expect(desiredFingerprint).toHaveBeenCalledWith(repository, service, {
    setupVersion: "fedcba9876543210",
  });
});

test("a new Kubernetes API address is a new desired state, so a deployed service release is upgraded, not only waited on", async () => {
  const service = fakeComponent({ name: "kore-agent-runtime" });
  vi.mocked(kubernetesApiAddressVersion).mockResolvedValue("new-address");
  vi.mocked(desiredFingerprint).mockImplementation((_repo, _c, runtime) =>
    runtime?.apiAddressVersion === "new-address" ? "fp-new" : "fp-desired",
  );
  const { runner, run } = fakeRunner(() => deployed("fp-desired"));

  await reconcileIfNeeded(repository, runner, service);

  expect(run.mock.calls.map(([, args]) => args[0])).toEqual([
    "history",
    "upgrade",
  ]);
});
