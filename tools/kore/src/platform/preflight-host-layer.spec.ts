import { beforeEach, expect, test, vi } from "vitest";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { hostAppliedProblems } from "./preflight-host-applied.js";
import { hostProblems } from "./preflight-host.js";
import {
  hostLayerProblems,
  remoteRefusalProblems,
} from "./preflight-host-layer.js";
import { REMOTE_REFUSAL_FLAG } from "./preflight-host-remote.js";
import type { MissingPrerequisite } from "./preflight-message.js";
import { onHostClusterProblems } from "./preflight-on-host-cluster.js";

vi.mock("./preflight-host.js");
vi.mock("./preflight-host-applied.js");
vi.mock("./preflight-on-host-cluster.js");

const vps = fakeRepository({ name: "vps", provider: "managed" });
const vpsFlagOn = fakeRepository({
  name: "vps",
  provider: "managed",
  features: { [REMOTE_REFUSAL_FLAG]: true },
});
const vpsFlagOff = fakeRepository({
  name: "vps",
  provider: "managed",
  features: { [REMOTE_REFUSAL_FLAG]: false },
});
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
  vi.mocked(hostProblems).mockResolvedValue([]);
  vi.mocked(onHostClusterProblems).mockResolvedValue([]);
  vi.mocked(hostAppliedProblems).mockResolvedValue([]);
});

test("without the on-host option, the host check runs, and the on-host checks do not run", async () => {
  const { runner } = fakeRunner();
  await hostLayerProblems(vps, runner, false);
  expect(hostProblems).toHaveBeenCalledWith(vps, runner);
  expect(onHostClusterProblems).not.toHaveBeenCalled();
  expect(hostAppliedProblems).not.toHaveBeenCalled();
});

test("with the flag on and without the on-host option, the host layer returns the remote refusal alone and does not run the host check", async () => {
  const { runner } = fakeRunner();
  await expect(hostLayerProblems(vpsFlagOn, runner, false)).resolves.toEqual([
    remoteRefusal,
  ]);
  expect(hostProblems).not.toHaveBeenCalled();
});

test("the remote refusal is returned alone with the flag on and without the on-host option, and is not returned otherwise", async () => {
  expect(remoteRefusalProblems(vpsFlagOn, false)).toEqual([remoteRefusal]);
  expect(remoteRefusalProblems(vpsFlagOn, true)).toBeUndefined();
  expect(remoteRefusalProblems(vpsFlagOff, false)).toBeUndefined();
  expect(hostProblems).not.toHaveBeenCalled();
});

test("with the flag off and without the on-host option, the host layer returns only the host check's problems and no remote refusal", async () => {
  const { runner } = fakeRunner();
  await expect(hostLayerProblems(vpsFlagOff, runner, false)).resolves.toEqual(
    [],
  );
  vi.mocked(hostProblems).mockResolvedValue([missing("host check diff")]);
  await expect(hostLayerProblems(vpsFlagOff, runner, false)).resolves.toEqual([
    missing("host check diff"),
  ]);
});

test("with the on-host option, the host check does not run, the remote refusal is not returned with the flag on or off, and the on-host cluster and host applied checks run in its place", async () => {
  const { runner } = fakeRunner();
  await expect(hostLayerProblems(vpsFlagOn, runner, true)).resolves.toEqual([]);
  await expect(hostLayerProblems(vpsFlagOff, runner, true)).resolves.toEqual(
    [],
  );
  expect(hostProblems).not.toHaveBeenCalled();
  expect(onHostClusterProblems).toHaveBeenCalledWith(vpsFlagOff, runner);
  expect(hostAppliedProblems).toHaveBeenCalledWith(vpsFlagOff, runner);
});

test("with the on-host option, the problems of both on-host checks are returned together, the cluster first", async () => {
  vi.mocked(onHostClusterProblems).mockResolvedValue([
    missing("on-host cluster"),
  ]);
  vi.mocked(hostAppliedProblems).mockResolvedValue([missing("host layer")]);
  const { runner } = fakeRunner();
  await expect(hostLayerProblems(vps, runner, true)).resolves.toEqual([
    missing("on-host cluster"),
    missing("host layer"),
  ]);
});
