import { beforeEach, expect, test, vi } from "vitest";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import {
  hostLayerProblems,
  remoteRefusalProblems,
} from "./preflight-host-layer.js";
import type { MissingPrerequisite } from "./preflight-message.js";
import { onHostClusterProblems } from "./preflight-on-host-cluster.js";

vi.mock("./preflight-on-host-cluster.js");

const vps = fakeRepository({ name: "vps", provider: "managed" });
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
  vi.mocked(onHostClusterProblems).mockResolvedValue([]);
});

test("without the on-host option, the remote refusal is returned, whatever the flags say", () => {
  expect(remoteRefusalProblems(false)).toEqual([remoteRefusal]);
});

test("with the on-host option, no remote refusal is returned", () => {
  expect(remoteRefusalProblems(true)).toBeUndefined();
});

test("with the on-host option, the on-host cluster check runs for this run's repository and runner, and its problems are returned as they are", async () => {
  vi.mocked(onHostClusterProblems).mockResolvedValue([
    missing("on-host cluster"),
  ]);
  const { runner } = fakeRunner();
  await expect(hostLayerProblems(vps, runner)).resolves.toEqual([
    missing("on-host cluster"),
  ]);
  expect(onHostClusterProblems).toHaveBeenCalledWith(vps, runner);
});
