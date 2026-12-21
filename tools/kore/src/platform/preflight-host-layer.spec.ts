import { beforeEach, expect, test, vi } from "vitest";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { hostAppliedProblems } from "./preflight-host-applied.js";
import { hostLayerProblems } from "./preflight-host-layer.js";
import type { MissingPrerequisite } from "./preflight-message.js";
import { onHostClusterProblems } from "./preflight-on-host-cluster.js";

vi.mock("./preflight-host-applied.js");
vi.mock("./preflight-on-host-cluster.js");

const vps = fakeRepository({ name: "vps", provider: "managed" });
const missing = (name: string): MissingPrerequisite => ({
  name,
  problem: `${name} is missing`,
  fix: `supply ${name}`,
});

beforeEach(() => {
  vi.mocked(onHostClusterProblems).mockResolvedValue([]);
  vi.mocked(hostAppliedProblems).mockResolvedValue([]);
});

test("without the on-host option, no host layer check runs and no problem is returned", async () => {
  const { runner } = fakeRunner();
  await expect(hostLayerProblems(vps, runner, false)).resolves.toEqual([]);
  expect(onHostClusterProblems).not.toHaveBeenCalled();
  expect(hostAppliedProblems).not.toHaveBeenCalled();
});

test("with the on-host option, the on-host cluster and host applied checks run", async () => {
  const { runner } = fakeRunner();
  await hostLayerProblems(vps, runner, true);
  expect(onHostClusterProblems).toHaveBeenCalledWith(vps, runner);
  expect(hostAppliedProblems).toHaveBeenCalledWith(vps, runner);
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
