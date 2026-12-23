import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { hostAddressProblems } from "./preflight-host-addresses.js";
import {
  hostLayerProblems,
  remoteRefusalProblems,
} from "./preflight-host-layer.js";
import { kubeProblems } from "./preflight-kube.js";
import { lockProblems } from "./preflight-locks.js";
import {
  renderMissing,
  type MissingPrerequisite,
} from "./preflight-message.js";
import { sopsProblems } from "./preflight-sops.js";
import { platformPreflight } from "./preflight.js";

vi.mock("../config/index.js");
vi.mock("./preflight-host-addresses.js");
vi.mock("./preflight-host-layer.js");
vi.mock("./preflight-kube.js");
vi.mock("./preflight-locks.js");
vi.mock("./preflight-message.js");
vi.mock("./preflight-sops.js");

const vps = fakeRepository({ name: "vps", provider: "managed" });
const locks = { chartLock: "chart.json", templateLock: "template.json" };
const onHostRun = { onHost: true };
const missing = (name: string): MissingPrerequisite => ({
  name,
  problem: `${name} is missing`,
  fix: `supply ${name}`,
});
const remoteRefusal: MissingPrerequisite = {
  name: "host layer",
  problem:
    "the vps host layer has no remote check: the Ansible target kore-vps expired",
  fix: "run kore platform up --on-host on the host, with the flag platform-rollout-apply on",
};

beforeEach(() => {
  vi.mocked(sopsProblems).mockReturnValue([]);
  vi.mocked(lockProblems).mockResolvedValue([]);
  vi.mocked(kubeProblems).mockResolvedValue([]);
  vi.mocked(hostLayerProblems).mockResolvedValue([]);
  vi.mocked(hostAddressProblems).mockResolvedValue([]);
  vi.mocked(featureEnabled).mockReturnValue(false);
  vi.mocked(remoteRefusalProblems).mockImplementation((onHost) =>
    onHost ? undefined : [remoteRefusal],
  );
  vi.mocked(renderMissing).mockReturnValue("RENDERED");
});

test("an environment other than vps runs no preflight check, so its platform up is unchanged", async () => {
  const { runner, run } = fakeRunner();
  await platformPreflight(
    fakeRepository({ name: "local", provider: "k3d" }),
    runner,
    locks,
  );
  expect(sopsProblems).not.toHaveBeenCalled();
  expect(lockProblems).not.toHaveBeenCalled();
  expect(kubeProblems).not.toHaveBeenCalled();
  expect(hostLayerProblems).not.toHaveBeenCalled();
  expect(hostAddressProblems).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("a vps run with the on-host option and every prerequisite present passes, and renders no refusal", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const { runner } = fakeRunner();
  await expect(
    platformPreflight(vps, runner, locks, onHostRun),
  ).resolves.toBeUndefined();
  expect(renderMissing).not.toHaveBeenCalled();
});

test("a vps run without the on-host option is refused with the remote refusal alone, and no cluster probe, host check or runner call happens", async () => {
  const { runner, run } = fakeRunner();
  await expect(platformPreflight(vps, runner, locks)).rejects.toThrow(
    "RENDERED",
  );
  expect(renderMissing).toHaveBeenCalledWith("vps", [remoteRefusal]);
  expect(kubeProblems).not.toHaveBeenCalled();
  expect(hostLayerProblems).not.toHaveBeenCalled();
  expect(hostAddressProblems).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("a vps run without the on-host option is refused whichever flags are on, so no flag lets it past the refusal", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const { runner } = fakeRunner();
  await expect(platformPreflight(vps, runner, locks)).rejects.toThrow(
    "RENDERED",
  );
  expect(renderMissing).toHaveBeenCalledWith("vps", [remoteRefusal]);
  expect(kubeProblems).not.toHaveBeenCalled();
  expect(hostLayerProblems).not.toHaveBeenCalled();
});

test("a vps run missing several prerequisites with the on-host option is refused with all of them in one message, not the first", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(sopsProblems).mockReturnValue([missing("sops recipient")]);
  vi.mocked(lockProblems).mockResolvedValue([missing("release chart lock")]);
  vi.mocked(kubeProblems).mockResolvedValue([missing("tailnet reachability")]);
  vi.mocked(hostLayerProblems).mockResolvedValue([missing("on-host cluster")]);
  const { runner } = fakeRunner();
  await expect(
    platformPreflight(vps, runner, locks, onHostRun),
  ).rejects.toThrow("RENDERED");
  expect(renderMissing).toHaveBeenCalledWith("vps", [
    missing("sops recipient"),
    missing("release chart lock"),
    missing("tailnet reachability"),
    missing("on-host cluster"),
  ]);
});

test("every check runs even when an earlier one finds a prerequisite missing, so none is left unnamed", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(sopsProblems).mockReturnValue([missing("sops recipient")]);
  const { runner } = fakeRunner();
  await expect(
    platformPreflight(vps, runner, locks, onHostRun),
  ).rejects.toThrow();
  expect(lockProblems).toHaveBeenCalled();
  expect(kubeProblems).toHaveBeenCalled();
  expect(hostLayerProblems).toHaveBeenCalled();
});

test("the locks checked are the two the run was given, and the cluster and host checks get this run's repository and runner", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const { runner } = fakeRunner();
  await platformPreflight(vps, runner, locks, onHostRun);
  expect(lockProblems).toHaveBeenCalledWith(locks);
  expect(kubeProblems).toHaveBeenCalledWith(vps, runner);
  expect(hostLayerProblems).toHaveBeenCalledWith(vps, runner);
  expect(hostAddressProblems).toHaveBeenCalledWith(vps, runner);
});

test("a vps run whose host-address ConfigMap is missing is refused with that prerequisite named with the others, before any change", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(hostAddressProblems).mockResolvedValue([missing("host addresses")]);
  const { runner } = fakeRunner();
  await expect(
    platformPreflight(vps, runner, locks, onHostRun),
  ).rejects.toThrow("RENDERED");
  expect(renderMissing).toHaveBeenCalledWith("vps", [
    missing("host addresses"),
  ]);
});

test("without the on-host option, the platform-rollout-apply flag is not read, and the refusal is the only check", async () => {
  const { runner } = fakeRunner();
  await expect(platformPreflight(vps, runner, locks)).rejects.toThrow(
    "RENDERED",
  );
  expect(featureEnabled).not.toHaveBeenCalled();
  expect(remoteRefusalProblems).toHaveBeenCalledWith(false);
});

test("an on-host run is refused with the option and the flag named, before any check runs, while the flag is off", async () => {
  const { runner, run } = fakeRunner();
  await expect(
    platformPreflight(vps, runner, locks, { onHost: true }),
  ).rejects.toThrow("--on-host");
  await expect(
    platformPreflight(vps, runner, locks, { onHost: true }),
  ).rejects.toThrow("platform-rollout-apply");
  expect(featureEnabled).toHaveBeenCalledWith(
    vps.environment,
    "platform-rollout-apply",
  );
  expect(sopsProblems).not.toHaveBeenCalled();
  expect(lockProblems).not.toHaveBeenCalled();
  expect(kubeProblems).not.toHaveBeenCalled();
  expect(hostLayerProblems).not.toHaveBeenCalled();
  expect(hostAddressProblems).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("an on-host run is refused in an environment other than vps while the flag is off, so no environment reaches it unguarded", async () => {
  const { runner, run } = fakeRunner();
  const local = fakeRepository({ name: "local", provider: "k3d" });
  await expect(
    platformPreflight(local, runner, locks, { onHost: true }),
  ).rejects.toThrow("--on-host");
  expect(sopsProblems).not.toHaveBeenCalled();
  expect(hostLayerProblems).not.toHaveBeenCalled();
  expect(run).not.toHaveBeenCalled();
});

test("an on-host run on vps with the flag on checks the host layer in on-host mode, and every other check runs", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const { runner } = fakeRunner();
  await expect(
    platformPreflight(vps, runner, locks, onHostRun),
  ).resolves.toBeUndefined();
  expect(hostLayerProblems).toHaveBeenCalledWith(vps, runner);
  expect(sopsProblems).toHaveBeenCalled();
  expect(lockProblems).toHaveBeenCalledWith(locks);
  expect(kubeProblems).toHaveBeenCalledWith(vps, runner);
  expect(hostAddressProblems).toHaveBeenCalledWith(vps, runner);
});

test("an on-host run whose host layer check finds a problem is refused with that problem named with the others", async () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(sopsProblems).mockReturnValue([missing("sops recipient")]);
  vi.mocked(hostLayerProblems).mockResolvedValue([missing("host layer")]);
  const { runner } = fakeRunner();
  await expect(
    platformPreflight(vps, runner, locks, onHostRun),
  ).rejects.toThrow("RENDERED");
  expect(renderMissing).toHaveBeenCalledWith("vps", [
    missing("sops recipient"),
    missing("host layer"),
  ]);
});
