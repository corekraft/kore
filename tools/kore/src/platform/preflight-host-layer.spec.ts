import { beforeEach, expect, test, vi } from "vitest";
import { fakeRepository, fakeRunner } from "./platform-support.js";
import { hostAppliedProblems } from "./preflight-host-applied.js";
import { hostProblems } from "./preflight-host.js";
import { hostLayerProblems } from "./preflight-host-layer.js";
import type { MissingPrerequisite } from "./preflight-message.js";
import { onHostClusterProblems } from "./preflight-on-host-cluster.js";

vi.mock("./preflight-host.js");
vi.mock("./preflight-host-applied.js");
vi.mock("./preflight-on-host-cluster.js");

const vps = fakeRepository({ name: "vps", provider: "managed" });
const missing = (name: string): MissingPrerequisite => ({
  name,
  problem: `${name} is missing`,
  fix: `supply ${name}`,
});

beforeEach(() => {
  vi.mocked(hostProblems).mockResolvedValue([]);
  vi.mocked(onHostClusterProblems).mockResolvedValue([]);
  vi.mocked(hostAppliedProblems).mockResolvedValue([]);
});

test("without the on-host option, the host check is the whole host layer, and the on-host checks do not run", async () => {
  const { runner } = fakeRunner();
  await hostLayerProblems(vps, runner, false);
  expect(hostProblems).toHaveBeenCalledWith(vps, runner);
  expect(onHostClusterProblems).not.toHaveBeenCalled();
  expect(hostAppliedProblems).not.toHaveBeenCalled();
});

test("with the on-host option, the host check does not run, and the on-host cluster and host applied checks run in its place", async () => {
  const { runner } = fakeRunner();
  await hostLayerProblems(vps, runner, true);
  expect(hostProblems).not.toHaveBeenCalled();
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
